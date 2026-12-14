"use client";

import { useState } from "react";

/** Client component. Its count survives a live reload, which shows that live reload works. */
export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div className="card">
      <CounterLabel count={count} />
      <button type="button" data-testid="add" onClick={() => setCount(count + 1)}>
        Add one
      </button>
    </div>
  );
}

function CounterLabel({ count }: { count: number }) {
  return <p data-testid="count">Count: {count}</p>;
}
