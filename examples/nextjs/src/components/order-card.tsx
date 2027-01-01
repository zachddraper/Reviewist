export type Order = { id: string; customer: string; total: string };

/** Server component. */
export function OrderCard({ order }: { order: Order }) {
  return (
    <section className="card order-card" data-testid={`order-${order.id}`}>
      <h2>Order {order.id}</h2>
      <OrderRow label="Customer" value={order.customer} />
      <OrderRow label="Total" value={order.total} />
    </section>
  );
}

function OrderRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
