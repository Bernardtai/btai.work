export type ChatSkin = 'showcase' | 'clay';

export function aiChatSkin(skin: ChatSkin) {
  if (skin === 'clay') {
    return {
      panel:
        'flex flex-col min-h-0 h-full overflow-hidden rounded-clay border border-clay-line/80 bg-clay-surface shadow-clay',
      header: 'flex items-center justify-between gap-4 border-b border-clay-line p-4',
      heading: 'flex items-center gap-3',
      icon: 'flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-clay-accent-light to-clay-accent text-white shadow-clay-soft',
      kicker: 'text-[0.62rem] font-bold uppercase tracking-wide text-clay-muted',
      title: 'text-base font-bold text-clay-text',
      iconBtn:
        'flex h-8 w-8 items-center justify-center rounded-full bg-clay-soft text-clay-text hover:bg-clay-accent/15',
      messages: 'flex max-h-[28rem] flex-col gap-3 overflow-y-auto p-4 scrollbar-thin',
      messageUser: 'ml-auto max-w-[88%] rounded-clay-sm rounded-br-sm bg-clay-accent/20 px-3 py-2 text-right',
      messageAi: 'flex max-w-[88%] items-start gap-3',
      messageAiWide: 'flex w-full max-w-full items-start gap-3',
      messageBody: 'min-w-0 flex-1',
      messageName: 'inline-flex items-center gap-2 text-[0.62rem] font-bold text-clay-accent',
      messageTime: 'text-[0.52rem] font-medium text-clay-muted',
      messageText: 'mt-1 text-xs leading-relaxed text-clay-text',
      typing: 'mt-2 flex gap-1 rounded-clay-sm border border-clay-line bg-clay-raised px-3 py-2',
      typingDot: 'h-1.5 w-1.5 rounded-full bg-clay-accent-light animate-pulse',
      resultCard:
        'mt-2 rounded-clay-sm border border-clay-success/35 bg-gradient-to-br from-clay-success/12 to-clay-accent/8 p-3',
      resultVideo: 'mt-3 w-full rounded-clay-sm border border-clay-line',
      resultActions: 'mt-3 flex flex-wrap gap-2',
      composer: 'border-t border-clay-line p-3',
      composerInput:
        'w-full resize-none rounded-clay-sm border border-clay-line bg-clay-raised px-3 py-2 text-xs text-clay-text outline-none focus:border-clay-accent/50 focus:ring-2 focus:ring-clay-accent/12',
      tools: 'mt-2 flex items-center gap-2',
      sendBtn:
        'flex h-11 w-14 items-center justify-center rounded-full bg-gradient-to-br from-clay-warning to-clay-accent text-white shadow-clay-soft disabled:opacity-40',
      secondaryBtn: 'inline-flex items-center gap-1 rounded-clay-pill border border-clay-line bg-clay-raised px-3 py-2 text-xs font-bold text-clay-text',
      primaryBtn: 'inline-flex items-center gap-1 rounded-clay-pill bg-gradient-to-br from-clay-accent-light to-clay-accent px-3 py-2 text-xs font-bold text-white shadow-clay-soft',
      resultWrap: 'min-w-0 flex-1',
      resultKicker: 'text-[0.55rem] font-bold uppercase tracking-wide text-clay-muted',
      resultTitle: 'text-sm font-bold text-clay-text',
      resultMeta: 'text-xs text-clay-muted',
      composerTextarea:
        'w-full resize-none rounded-clay-sm border border-clay-line bg-clay-raised px-3 py-2 text-xs text-clay-text outline-none focus:border-clay-accent/50 focus:ring-2 focus:ring-clay-accent/12',
      iconBtnRecording: 'flex h-8 w-8 items-center justify-center rounded-full bg-clay-accent/20 text-clay-accent',
      replayBtn: 'inline-flex items-center gap-1 rounded-clay-pill border border-clay-line bg-clay-raised px-3 py-1.5 text-xs font-bold text-clay-text',
    };
  }

  return {
    panel: 'ref-panel ref-chat-layout ref-chat-demo',
    header: 'ref-detail-header',
    heading: 'ref-detail-heading',
    icon: 'ref-detail-icon',
    kicker: 'ref-screen-kicker',
    title: 'text-base font-semibold',
    iconBtn: 'ref-arrow-button',
    messages: 'ref-chat-messages',
    messageUser: 'ref-chat-message ref-chat-message-user',
    messageAi: 'ref-chat-message ref-chat-message-ai',
    messageAiWide: 'ref-chat-message ref-chat-message-ai ref-chat-message-wide',
    messageBody: 'ref-chat-message-body',
      messageName: 'ref-chat-message-name',
      messageTime: '',
      messageText: '',
    typing: 'ref-chat-typing',
    typingDot: '',
    resultCard: 'ref-chat-result-card ref-crew-result ref-crew-result-done',
    resultVideo: 'ref-chat-result-video',
    resultActions: 'ref-chat-result-actions',
    composer: 'ref-chat-composer',
    composerInput: '',
    tools: 'ref-chat-tools',
    sendBtn: 'ref-play-button',
    secondaryBtn: 'ref-secondary-button ref-inline',
    primaryBtn: 'ref-white-button ref-inline',
    resultWrap: 'ref-chat-result-wrap',
    resultKicker: 'ref-screen-kicker',
    resultTitle: '',
    resultMeta: '',
    composerTextarea: '',
    iconBtnRecording: 'ref-arrow-button ref-filter-recording',
    replayBtn: 'ref-white-button ref-inline ref-chat-replay-btn',
  };
}

export function chatChoiceSkin(skin: ChatSkin) {
  if (skin === 'clay') {
    return {
      group: 'mt-2 flex flex-wrap gap-2',
      button:
        'rounded-clay-pill border border-clay-line bg-clay-raised px-3.5 py-2 text-xs font-bold text-clay-text shadow-clay-soft transition will-change-transform hover:border-clay-accent/40 hover:bg-clay-accent/12 disabled:opacity-50',
    };
  }

  return {
    group: 'ref-chat-choices',
    button: 'ref-chat-choice',
  };
}

export function workerSequenceSkin(skin: ChatSkin) {
  if (skin === 'clay') {
    return {
      root: 'mt-2 rounded-clay-sm border border-clay-line bg-clay-soft/80 p-3',
      head: 'mb-2 flex flex-wrap items-center justify-between gap-2',
      kicker: 'text-[0.55rem] font-bold uppercase tracking-wide text-clay-muted',
      estimate:
        'inline-flex items-center gap-1 rounded-clay-pill bg-clay-accent/15 px-2.5 py-1 text-[0.55rem] font-bold text-clay-accent',
      estimateIcon: 'h-2.5 w-2.5 shrink-0',
      list: 'space-y-2',
      row: 'flex items-start gap-3 rounded-clay-sm border border-clay-line/80 bg-clay-surface p-2',
      rowDone: 'border-clay-success/35 bg-clay-success/10',
      rowRunning: 'border-clay-warning/40 bg-clay-warning/10',
      rowWaiting: 'border-clay-blue/35 bg-clay-blue/10',
      copy: 'min-w-0 flex-1',
      name: 'text-xs font-bold text-clay-text',
      prompt: 'line-clamp-2 text-[0.58rem] text-clay-muted',
      phaseLabel: 'mt-0.5 text-[0.62rem] font-medium text-clay-accent',
      meta: 'mt-1.5 flex flex-wrap items-center gap-2 text-[0.55rem] text-clay-muted',
      credit: 'inline-flex items-center gap-1 font-bold text-clay-accent',
      creditIcon: 'h-2.5 w-2.5 shrink-0',
      badge:
        'inline-flex items-center rounded-clay-pill border border-current/15 px-2.5 py-1 text-[0.55rem] font-bold leading-none shadow-clay-soft',
      actions: 'mt-3 flex flex-wrap gap-2',
      editBtn:
        'inline-flex items-center gap-1 rounded-clay-pill border border-clay-line bg-clay-raised px-3 py-2 text-xs font-bold text-clay-text',
      startBtn:
        'inline-flex items-center gap-1 rounded-clay-pill bg-gradient-to-br from-clay-accent-light to-clay-accent px-3 py-2 text-xs font-bold text-white shadow-clay-soft disabled:opacity-40',
      stepChip:
        'flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-clay-sm border border-clay-line/70 bg-clay-soft/80 text-clay-accent shadow-clay-soft',
      stepLabel: 'text-[0.42rem] font-bold uppercase tracking-wider text-clay-muted leading-none',
      stepNum: 'text-base font-black leading-none tabular-nums',
    };
  }

  return {
    root: 'ref-chat-worker-sequence',
    head: 'ref-chat-worker-head',
    kicker: 'ref-chat-worker-kicker',
    estimate: 'ref-chat-worker-estimate',
    estimateIcon: '',
    list: 'ref-chat-worker-list',
    row: 'ref-chat-worker-row',
    rowDone: 'ref-activity-worker-done',
    rowRunning: 'ref-activity-worker-running',
    rowWaiting: 'ref-activity-worker-waiting',
    copy: 'ref-chat-worker-copy',
    name: '',
    prompt: 'ref-chat-worker-prompt',
    phaseLabel: 'ref-chat-worker-phase',
    meta: 'ref-activity-meta',
    credit: '',
    creditIcon: '',
    badge: 'ref-worker-status',
    actions: 'ref-chat-crew-actions',
    editBtn: 'ref-secondary-button ref-inline',
    startBtn: 'ref-white-button ref-inline',
    stepChip: '',
    stepLabel: '',
    stepNum: '',
  };
}
