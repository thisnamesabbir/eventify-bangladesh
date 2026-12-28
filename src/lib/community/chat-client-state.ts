export type MessageListState = "loading" | "error" | "empty" | "messages";

export function isCurrentMessageRequest(
  requestId: number,
  currentRequestId: number,
  requestedChannelId: string,
  activeChannelId: string,
) {
  return requestId === currentRequestId && requestedChannelId === activeChannelId;
}

export function getMessageListState(loading: boolean, error: string, messageCount: number): MessageListState {
  if (loading) return "loading";
  if (error) return "error";
  return messageCount ? "messages" : "empty";
}
