import { isAdminRequest } from "@/lib/admin-auth";
import { resumeChatStream } from "@/lib/chat-request";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isAdminRequest(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  return resumeChatStream(request, id, "adminChatFlow");
}
