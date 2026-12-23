import { resumeChatStream } from "@/lib/chat-request";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return resumeChatStream(request, id, "chatFlow");
}
