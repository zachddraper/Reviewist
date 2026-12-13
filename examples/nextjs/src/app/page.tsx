import { Counter } from "@/components/counter";
import { OrderCard } from "@/components/order-card";

const ORDERS = Array.from({ length: 12 }, (_, i) => ({
  id: `A${i + 1}`,
  customer: `Sample customer ${i + 1}`,
  total: `$${(i + 1) * 25}.00`,
}));

export default function HomePage() {
  return (
    <>
      <h1>Orders</h1>
      <Counter />
      {ORDERS.map((order) => (
        <OrderCard key={order.id} order={order} />
      ))}
    </>
  );
}
