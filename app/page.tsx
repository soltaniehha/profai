import { ChatPage } from "@/components/chat/ChatPage";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";

export default async function Home() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value || "";
  const username = token ? await verifySession(token) : null;
  if (!username) {
    redirect("/login");
  }
  return <ChatPage />;
}
