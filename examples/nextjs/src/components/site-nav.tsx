import Link from "next/link";

export function SiteNav() {
  return (
    <nav>
      <Link href="/">Orders</Link>
      <Link href="/account">Account</Link>
      <Link href="/review" prefetch={false}>Review</Link>
      <Link href="/crash">Page crash</Link>
      <Link href="/server-crash" prefetch={false}>Server crash</Link>
    </nav>
  );
}
