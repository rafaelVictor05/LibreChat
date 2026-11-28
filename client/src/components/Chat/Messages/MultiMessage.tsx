import { useEffect, useCallback, useRef } from 'react';
import { isAssistantsEndpoint } from 'librechat-data-provider';
import { useRecoilState, useRecoilCallback, useSetRecoilState } from 'recoil';
import type { TMessage } from 'librechat-data-provider';
import type { TMessageProps } from '~/common';
import MessageContent from '~/components/Messages/MessageContent';
import { findBranchIndex, scrollToMessage } from '~/utils';
import MessageParts from './MessageParts';
import Message from './Message';
import store from '~/store';

export default function MultiMessage({
  // messageId is used recursively here
  messageId,
  messagesTree,
  currentEditId,
  setCurrentEditId,
}: TMessageProps) {
  const [siblingIdx, setSiblingIdx] = useRecoilState(store.messagesSiblingIdxFamily(messageId));

  const setSiblingIdxRev = useCallback(
    (value: number) => {
      setSiblingIdx((messagesTree?.length ?? 0) - value - 1);
    },
    [messagesTree?.length, setSiblingIdx],
  );

  const treeRef = useRef(messagesTree);
  treeRef.current = messagesTree;
  const setSearchTarget = useSetRecoilState(store.searchTargetMessageId);
  const getSearchTarget = useRecoilCallback(
    ({ snapshot }) =>
      () =>
        snapshot.getLoadable(store.searchTargetMessageId).getValue(),
    [],
  );

  /** Selects the branch leading to an opened search result; returns whether one was selected */
  const applySearchTarget = useCallback((): boolean => {
    const tree = treeRef.current ?? [];
    const targetId = getSearchTarget();
    const branchIdx = targetId ? findBranchIndex(tree, targetId) : -1;
    if (!targetId || branchIdx < 0) {
      return false;
    }
    setSiblingIdx(tree.length - branchIdx - 1);
    if (tree[branchIdx].messageId === targetId) {
      setSearchTarget(null);
      scrollToMessage(targetId);
    }
    return true;
  }, [getSearchTarget, setSearchTarget, setSiblingIdx]);

  useEffect(() => {
    // reset siblingIdx when the tree changes, mostly when a new message is submitting.
    if (!applySearchTarget()) {
      setSiblingIdx(0);
    }
  }, [messagesTree?.length, setSiblingIdx, applySearchTarget]);

  useEffect(() => {
    // this instance is reused when an ancestor switches branch, so re-apply on a new parent
    applySearchTarget();
  }, [messageId, applySearchTarget]);

  useEffect(() => {
    if (messagesTree?.length && siblingIdx >= messagesTree.length) {
      setSiblingIdx(0);
    }
  }, [siblingIdx, messagesTree?.length, setSiblingIdx]);

  if (!(messagesTree && messagesTree.length)) {
    return null;
  }

  const currentSiblingIdx = messagesTree.length - siblingIdx - 1;
  const message = messagesTree[currentSiblingIdx] as TMessage | undefined;

  if (!message) {
    return null;
  }

  /**
   * No explicit key — React uses positional reconciliation since MultiMessage
   * always renders exactly one child at this position.
   *
   * Both messageId and parentMessageId change during the SSE lifecycle
   * (client UUID → createdHandler ID → server ID), so neither can serve as a
   * stable key. Using either caused React to unmount/remount the entire subtree
   * on each SSE event, destroying memoized state and causing visible flickering.
   *
   * Without a key, React reuses the component instance and updates props in place.
   * The memo comparators on ContentRender/MessageRender handle field-level diffing,
   * and sibling switches work correctly because the message prop changes entirely.
   */
  const sharedProps = {
    message,
    currentEditId,
    setCurrentEditId,
    siblingIdx: currentSiblingIdx,
    siblingCount: messagesTree.length,
    setSiblingIdx: setSiblingIdxRev,
  };

  if (isAssistantsEndpoint(message.endpoint) && message.content) {
    return <MessageParts {...sharedProps} />;
  } else if (message.content) {
    return <MessageContent {...sharedProps} />;
  }

  return <Message {...sharedProps} />;
}
