// On Windows, a moved or resized WezTerm pane can reach ConPTY before Node
// refreshes its cached TTY dimensions. Read the underlying size as a fallback.
export function watchWezTermResize(stdout, clearFrame) {
  let columns = stdout.columns;
  let rows = stdout.rows;
  const onResize = () => {
    if (stdout.columns === columns && stdout.rows === rows) return;
    columns = stdout.columns;
    rows = stdout.rows;
    clearFrame();
  };
  stdout.prependListener('resize', onResize);

  const refresh = () => {
    const handle = stdout._handle;
    if (stdout.destroyed || typeof handle?.getWindowSize !== 'function') return;
    const size = [];
    if (handle.getWindowSize(size)) return;
    const [nextColumns, nextRows] = size;
    if (!Number.isInteger(nextColumns) || !Number.isInteger(nextRows) || nextColumns < 1 || nextRows < 1) return;
    if (nextColumns === columns && nextRows === rows) return;
    stdout.columns = nextColumns;
    stdout.rows = nextRows;
    stdout.emit('resize');
  };
  refresh();
  const poll = setInterval(refresh, 400);
  poll.unref();
  return () => {
    clearInterval(poll);
    stdout.off('resize', onResize);
  };
}
