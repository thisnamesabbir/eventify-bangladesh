import assert from "node:assert/strict";
import test from "node:test";
import { getMessageListState, isCurrentMessageRequest } from "./chat-client-state.ts";

test("a pending request for the previous channel is stale after switching", () => {
  const pendingRequest = {
    requestId: 7,
    channelId: "channel-a",
  };
  const switchedChannel = {
    currentRequestId: 8,
    channelId: "channel-b",
  };

  assert.equal(
    isCurrentMessageRequest(
      pendingRequest.requestId,
      switchedChannel.currentRequestId,
      pendingRequest.channelId,
      switchedChannel.channelId,
    ),
    false,
  );
});

test("message loading errors render an error state instead of the empty state", () => {
  assert.equal(getMessageListState(true, "load failed", 0), "loading");
  assert.equal(getMessageListState(false, "load failed", 0), "error");
  assert.equal(getMessageListState(false, "", 0), "empty");
  assert.equal(getMessageListState(false, "", 1), "messages");
});
