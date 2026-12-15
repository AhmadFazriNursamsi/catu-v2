import { OrdersService } from './orders.service';

/** Daftar pelayanan: rincian diambil sekaligus (jumlah query tetap), dan setiap baris kembali ke pelayanan yang benar. */
function build(orders: any[], romo?: any) {
  const query = jest.fn(async (sql: string, _params?: unknown[]): Promise<any[]> => {
    if (sql.includes('FROM order_items\n')) {
      return [
        { id: 1, _orderId: 10, itemName: 'A', acceptedRomoId: 5 },
        { id: 2, _orderId: 20, itemName: 'B', acceptedRomoId: null },
        { id: 3, _orderId: 10, itemName: 'C', acceptedRomoId: 9 },
      ];
    }
    if (sql.includes('FROM order_reschedules')) return [{ id: 7, orderId: 20 }];
    if (sql.includes('FROM order_romo_handovers')) return [{ id: 9, orderId: 10 }, { id: 8, orderId: 10 }];
    if (sql.includes('r.code as role_code, p.kabupaten_kota_id')) return romo ? [romo] : [];
    return orders;
  });
  const svc: any = Object.create(OrdersService.prototype);
  svc.dataSource = { query };
  svc.autoSyncOrderStatuses = jest.fn();
  return { svc: svc as OrdersService, query };
}

describe('getOrders: rincian diambil sekaligus', () => {
  it('3 query rincian berapa pun jumlah pelayanan, urutan & kepemilikan baris benar', async () => {
    const { svc, query } = build([{ id: 20 }, { id: 10 }, { id: 30 }]);
    const res: any[] = await svc.getOrders();
    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[1][1]).toEqual([[20, 10, 30]]);
    expect(res.map((o) => o.items.map((i: any) => i.itemName))).toEqual([['B'], ['A', 'C'], []]);
    expect(res[0].items[0]).not.toHaveProperty('_orderId');
    expect(res.map((o) => o.rescheduleHistory.map((r: any) => r.id))).toEqual([[7], [], []]);
    expect(res.map((o) => o.handoverHistory.map((h: any) => h.id))).toEqual([[], [9, 8], []]);
  });

  it('tanpa pelayanan: tidak ada query rincian', async () => {
    const { svc, query } = build([]);
    expect(await svc.getOrders()).toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('Romo di luar wilayah tetap hanya melihat misa yang ditugaskan kepadanya', async () => {
    const { svc } = build([{ id: 10, paroki_id: 99 }], { role_code: 'ROMO_PAROKI', paroki_id: 7, kabupaten_kota_id: 1 });
    const res: any[] = await svc.getOrders(undefined, undefined, '5');
    expect(res[0].items.map((i: any) => i.itemName)).toEqual(['A']);
  });
});
