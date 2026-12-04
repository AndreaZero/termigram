const minSideWidth = 28;
const minMainWidth = 34;
const minPaneHeight = 7;

export function chatPaneLayout({width, height, wide, browsing, active, bro, pinned}) {
  if (!wide || (active === bro && !pinned.length && width < 91)) {
    return browsing ? {listWidth: width, rows: []}
      : {listWidth: 0, rows: [[{key: active, width, height}]]};
  }

  const sideKeys = [...(bro === null ? [] : [bro]), ...pinned];
  const showSidePanes = pinned.length > 0 || width >= 91 && sideKeys.length > 0;
  const listWidth = Math.max(26, Math.min(38, Math.floor(width * (showSidePanes ? 0.24 : 0.31))));
  const gridWidth = width - listWidth - 1;
  const firstCapacity = showSidePanes ? Math.floor((gridWidth - minMainWidth) / (minSideWidth + 1)) : 0;
  const lowerCapacity = Math.floor((gridWidth + 1) / (minSideWidth + 1));
  const maxRows = Math.max(1, Math.floor((height + 1) / (minPaneHeight + 1)));
  const capacity = firstCapacity + (pinned.length ? (maxRows - 1) * lowerCapacity : 0);
  const visible = sideKeys.slice(0, capacity);
  if (capacity && active !== 'main' && !visible.includes(active)) visible[visible.length - 1] = active;

  const groups = [[capacity || active === 'main' ? 'main' : active, ...visible.slice(0, firstCapacity)]];
  for (let start = firstCapacity; start < visible.length; start += lowerCapacity) {
    groups.push(visible.slice(start, start + lowerCapacity));
  }

  const rowHeight = Math.floor((height - groups.length + 1) / groups.length);
  const extraRows = (height - groups.length + 1) % groups.length;
  const rows = groups.map((group, index) => {
    const paneHeight = rowHeight + Number(index < extraRows);
    const sideCount = group.length - 1;
    const space = gridWidth - sideCount;
    if (!index && sideCount) {
      const sideWidth = Math.min(42, Math.max(minSideWidth, Math.floor(width * 0.27)),
        Math.floor((space - minMainWidth) / sideCount));
      return group.map((key, slot) => ({key, width: slot ? sideWidth : space - sideCount * sideWidth, height: paneHeight}));
    }
    const paneWidth = Math.floor(space / group.length);
    return group.map((key, slot) => ({key, width: paneWidth + Number(slot < space % group.length), height: paneHeight}));
  });
  return {listWidth, rows};
}
