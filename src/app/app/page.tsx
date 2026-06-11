import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import BobApp from "@/components/BobApp";

export default async function AppPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  return <BobApp />;
}
