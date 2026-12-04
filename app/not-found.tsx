import Link from "next/link";
import extra from "@/components/production.module.css";

export default function NotFound() {
  return (
    <main className={extra.errorPage}>
      <div>
        <h1>Out of bounds.</h1>
        <p>There is nothing at this address.</p>
        <Link href="/">Back to the map</Link>
      </div>
    </main>
  );
}
