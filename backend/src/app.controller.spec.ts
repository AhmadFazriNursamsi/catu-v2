import { Test, TestingModule } from '@nestjs/testing';
import {
  AuthController,
  OrdersController,
  AssignmentsController,
  ChatController,
} from './app.controller';
import { AuthService } from './modules/auth/auth.service';
import { PasswordService } from './modules/auth/password.service';
import { OrdersService } from './modules/orders/orders.service';
import { OrderReviewsService } from './modules/orders/order-reviews.service';
import { AssignmentsService } from './modules/assignments/assignments.service';
import { ChatService } from './modules/chat/chat.service';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { FcmService } from './fcm.service';
import { AccessService } from './common/access/access.service';
import { OrderEventsService } from './modules/order-events/order-events.service';
import { EscalationService } from './modules/escalation/escalation.service';
import { EscalationSettingsService } from './modules/escalation/escalation-settings.service';
import { OrderGuardsService } from './modules/order-rules/order-guards.service';
import { LintasParokiService } from './modules/order-rules/lintas-paroki.service';
import { AssignmentWorkflowService } from './modules/assignments/assignment-workflow.service';
import { ApprovalPolicyService } from './modules/auth/approval-policy.service';
import { PasswordResetService } from './modules/otp/password-reset.service';
import { RegionTransferService } from './modules/region-transfer/region-transfer.service';
import { AkunAdminService } from './modules/auth/akun-admin.service';
import { AccountStatusService } from './common/access/account-status.service';
import { LoginLinkService } from './modules/login-link/login-link.service';
import { RomoCancelService } from './modules/orders/romo-cancel.service';
import * as bcrypt from 'bcrypt';

const adminUser = { sub: 1, roleCode: 'ADMIN' };

describe('CATU v2 Controllers & Services (Unit Tests)', () => {
  let authController: AuthController;
  let authService: AuthService;
  let ordersController: OrdersController;
  let assignmentsController: AssignmentsController;
  let chatController: ChatController;

  const mockQueryRunner = {
    connect: jest.fn().mockResolvedValue(undefined),
    startTransaction: jest.fn().mockResolvedValue(undefined),
    commitTransaction: jest.fn().mockResolvedValue(undefined),
    rollbackTransaction: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
    query: jest.fn().mockResolvedValue([]),
  };

  const mockDataSource = {
    query: jest.fn().mockResolvedValue([]),
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mocked.jwt.token'),
    signAsync: jest.fn().mockResolvedValue('mocked.jwt.token'),
    verify: jest.fn().mockReturnValue({ sub: 1, roleCode: 'UMAT' }),
    verifyAsync: jest.fn().mockResolvedValue({ sub: 1, roleCode: 'UMAT' }),
  };

  const mockFcmService = {
    sendPushToUsers: jest.fn().mockResolvedValue({ successCount: 1, failureCount: 0 }),
    registerDeviceToken: jest.fn().mockResolvedValue({ success: true }),
    unregisterDeviceToken: jest.fn().mockResolvedValue({ success: true }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [
        AuthController,
        OrdersController,
        AssignmentsController,
        ChatController,
      ],
      providers: [
        AuthService,
        PasswordService,
        OrdersService,
        AssignmentsService,
        ChatService,
        OrderReviewsService,
        AccessService,
        OrderEventsService,
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: FcmService,
          useValue: mockFcmService,
        },
        { provide: EscalationSettingsService, useValue: { get: jest.fn().mockResolvedValue({ ordoAfterMinutes: 10, koordinatorAfterMinutes: 20 }) } },
        { provide: EscalationService, useValue: { assertCanAccept: jest.fn().mockResolvedValue(undefined) } },
        // Penjaga keadaan pelayanan diuji terpisah (order-rules, perminyakan-flow.py); di sini cukup dilewati.
        { provide: OrderGuardsService, useValue: { assertNewOrderRefs: jest.fn().mockResolvedValue(undefined), assertExists: jest.fn().mockResolvedValue(undefined) } },
        // Aturan ganti peran diuji terpisah (registration-rules.spec); di sini akun target tidak ditemukan sehingga dilewati.
        { provide: RomoCancelService, useValue: { cancel: jest.fn() } },
        { provide: AccountStatusService, useValue: { invalidate: jest.fn() } },
        { provide: LoginLinkService, useValue: { invalidateForUser: jest.fn() } },
        { provide: ApprovalPolicyService, useValue: { load: jest.fn().mockResolvedValue(null) } },
        { provide: RegionTransferService, useValue: { extract: jest.fn().mockResolvedValue(null), request: jest.fn(), resolve: jest.fn().mockResolvedValue(null), annotate: jest.fn((r) => r) } },
        // Nonaktif / hapus akun oleh admin diuji terpisah (akun-admin.service.spec).
        { provide: AkunAdminService, useValue: { setAktif: jest.fn(), hapus: jest.fn(), riwayat: jest.fn() } },
        { provide: PasswordResetService, useValue: { requestOtp: jest.fn(), verifyOtp: jest.fn(), resetPassword: jest.fn() } },
        { provide: LintasParokiService, useValue: { afterCreate: jest.fn().mockResolvedValue(false) } },
        { provide: AssignmentWorkflowService, useFactory: (svc: AssignmentsService) => ({ respond: (id: number, dto: any, ctx: any) => svc.respondAssignment(String(id), { ...dto, romoId: ctx.romoId }) }), inject: [AssignmentsService] },
      ],
    }).compile();

    authController = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
    ordersController = module.get<OrdersController>(OrdersController);
    assignmentsController = module.get<AssignmentsController>(AssignmentsController);
    chatController = module.get<ChatController>(ChatController);

    jest.clearAllMocks();
    mockDataSource.query.mockResolvedValue([]);
    mockQueryRunner.query.mockResolvedValue([]);
    mockDataSource.createQueryRunner.mockReturnValue(mockQueryRunner);
  });

  describe('AuthController', () => {
    it('harus memproses registrasi user dan mengembalikan status PENDING_APPROVAL (auth_users + user_profiles)', async () => {
      mockQueryRunner.query
        .mockResolvedValueOnce([{ id: 1 }]) // 1. SELECT id FROM roles
        .mockResolvedValueOnce([]) // 2. SELECT pengurus
        .mockResolvedValueOnce([
          {
            id: 10,
            uuid: 'uuid-1234',
            phone_number: '6281234567890',
            account_status: 'PENDING_APPROVAL',
          },
        ]) // 3. INSERT INTO auth_users
        .mockResolvedValueOnce([]); // 4. INSERT INTO user_profiles

      mockDataSource.query.mockResolvedValue([]);

      const dto = {
        fullName: 'Umat Budi',
        phoneNumber: '6281234567890',
        password: 'password123',
        roleCode: 'UMAT' as any,
        lingkunganId: 1001,
      };

      const result = await authController.register(dto);

      expect(result).toBeDefined();
      expect(result.message).toContain('Registrasi berhasil');
      expect(result.user.accountStatus).toEqual('PENDING_APPROVAL');
    });

    it('harus berhasil memproses login dengan nomor HP valid', async () => {
      const hashed = await bcrypt.hash('password123', 10);
      mockDataSource.query.mockResolvedValueOnce([
        {
          id: 1,
          full_name: 'Umat Budi',
          phone_number: '6281234567890',
          password_hash: hashed,
          account_status: 'APPROVED',
          role_code: 'UMAT',
        },
      ]);

      const result = await authController.login({
        phoneNumber: '6281234567890',
        password: 'password123',
      });

      expect(result.accessToken).toBeDefined();
      expect(result.user?.fullName).toEqual('Umat Budi');
    });

    it('harus memperbarui status akun pada fitur Approval Registrasi', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([]) // UPDATE auth_users
        .mockResolvedValueOnce([{ full_name: 'Umat Budi' }]) // SELECT full_name
        .mockResolvedValueOnce([]); // INSERT user_approvals

      const result = await authService.approveRegistration({
        targetUserId: 10,
        action: 'APPROVED',
      });

      expect(result.message).toContain('telah berhasil di-APPROVED');
    });

    it('jejak audit mencatat penyetuju yang sebenarnya (bukan ID tetap)', async () => {
      mockDataSource.query.mockReset();
      mockDataSource.query.mockImplementation(async (sql: string) => (sql.includes('SELECT full_name') ? [{ full_name: 'Romo A' }] : []));

      await authService.approveRegistration({ targetUserId: 10, action: 'APPROVED' }, 1);

      const audit = mockDataSource.query.mock.calls.find(([sql]: [string]) => sql.includes('INSERT INTO user_approvals'));
      expect(audit).toBeDefined();
      expect(audit[0]).not.toMatch(/VALUES \(\$1, \d+,/);
      expect(audit[1]).toEqual([10, 1, 'APPROVED', null]);
    });
  });

  describe('OrdersController', () => {
    it('harus berhasil membuat Order Pelayanan & membentuk Group Chat WhatsApp otomatis', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('auth_users') && sql.includes('LIMIT 1')) return [{ id: 1 }];
        if (sql.includes('user_profiles') && sql.includes('WHERE user_id')) return [{ keuskupan_id: 1, paroki_id: 10 }];
        if (sql.includes('order_number_counters')) return [{ last_value: 1 }];
        if (sql.includes('INSERT INTO orders')) return [{ id: 101, order_number: 'ORD-20260811-0001', status: 'PENDING' }];
        if (sql.includes('INSERT INTO order_items')) return [{ id: 201 }];
        if (sql.includes('INSERT INTO chat_groups')) return [{ id: 50 }];
        return [];
      });

      const dto = {
        serviceCategoryId: 2,
        urgencyLevelId: 3,
        scheduledDate: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
        scheduledTime: '18:00',
        locationName: 'Rumah Duka Carolus Room 101',
        addressDetail: 'Jl. Salemba Raya No. 41',
        items: [{ itemName: 'Misa Penutupan Peti', locationName: 'Rumah Duka Carolus', scheduledDate: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), scheduledTimeStart: '18:00', scheduledTimeEnd: '19:30' }],
      };

      const result = await ordersController.createOrder(adminUser, dto);

      expect(result.order.id).toEqual(101);
      expect(result.chatGroupId).toEqual(50);
      expect(result.message).toContain('Group Chat WhatsApp telah otomatis dibentuk');
    });
  });

  describe('AssignmentsController', () => {
    it('harus memasukkan Romo ke Group Chat saat Romo menekan ACCEPT', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([{ id: 101, status: 'PENDING', accepted_romo_id: null }]) // existing orders
        .mockResolvedValueOnce([{ id: 101 }]) // update order
        .mockResolvedValueOnce([{ id: 50 }]) // chat group
        .mockResolvedValue([]); // other queries

      const result = await assignmentsController.respondAssignment(adminUser, '101', {
        status: 'ACCEPTED',
      });

      expect(result.status).toEqual('CONFIRMED');
      expect(result.message).toContain('CONFIRMED');
    });
  });

  describe('ChatController', () => {
    it('harus berhasil mengirim pesan chat ke WhatsApp Group', async () => {
      jest
        .spyOn(ChatService.prototype, 'getGroupMembers')
        .mockResolvedValue([{ user_id: 1, role_in_group: 'MEMBER' }] as any);
      mockDataSource.query
        .mockResolvedValueOnce([{ id: 50 }]) // resolveGroupId: chat_groups check
        .mockResolvedValueOnce([
          {
            id: 5001,
            chat_group_id: 50,
            sender_id: 1,
            message_type: 'TEXT',
            message: 'Halo Romo',
          },
        ]) // insert chat_messages
        .mockResolvedValue([]); // subsequent queries

      const result = await chatController.sendMessage(adminUser, '50', {
        messageType: 'TEXT',
        message: 'Halo Romo',
      });

      expect(result.message).toContain('Pesan berhasil terkirim');
      expect(result.data.id).toEqual(5001);
    });
  });
});
