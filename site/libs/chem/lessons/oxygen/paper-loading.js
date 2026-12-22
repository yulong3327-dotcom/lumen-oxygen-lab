const quarterTurn = Math.PI / 2;
const isTestTube = tube => ["BigTestTube", "SmallTestTube"].includes(tube?.name);

export function setupPaperSnap(main) {
  const view = main.viewStack;
  const paper = view.eqChildren.find(item => item.name === "PaperChannel");
  if (!paper) return;
  const {NBDrag, NBCommand, PIXI, TimelineMax} = window;
  const stop = NBDrag.event.STOP_DRAG;
  const previousArea = paper.hitArea;
  const bounds = paper.localBounds;
  paper.hitArea = new PIXI.Rectangle(bounds.x, bounds.y - 10, bounds.width, bounds.height + 20);
  let loading;

  function canLoad(tube) {
    return !main.isRestoring && !loading && !paper.destroyed && paper.parent === view.eqLayer &&
      !paper.ifPlugIn && !paper.hitTube && !paper.moveOuted && !paper.isEmpty() &&
      isTestTube(tube) && tube.parent && !tube.destroyed && tube.isOpen && !tube.noInteract &&
      !tube.ifExistPaper && !tube.addCotton && !tube.isDragging && Math.abs(tube.rotation - quarterTurn) <= .05;
  }

  function insert(tube) {
    if (!canLoad(tube)) return;
    const dial = tube.rotateSpriteIcon;
    const dialWasVisible = dial?.visible;
    const loadingState = {tube};
    loading = loadingState;
    paper.lumenLoading = true;
    paper.hitTube = tube;
    paper.ifPlugIn = true;
    tube.ifExistPaper = true;
    if (dial) dial.visible = false;
    NBDrag.removeDrag(paper);
    NBDrag.removeDrag(tube);
    tube.updateTransform();
    const b = tube.localBounds;
    const depth = b.y + b.height * .91;
    const mouth = paper.parent.toLocal(tube.getPutMedicinePoint());
    const bottom = paper.parent.toLocal(tube.toGlobal({x: 0, y: depth}));
    const active = () => loading === loadingState && !main.isRestoring &&
      !paper.destroyed && !tube.destroyed && paper.parent && tube.parent;

    function attach() {
      if (!active() || paper.parent === tube) return;
      tube.addChildAt(paper, 0);
      paper.position.set(0, depth);
      paper.rotation = -quarterTurn;
      paper.obj = {hitObj: tube, dragObj: paper};
      paper.listenDrop = true;
      paper.off("outTopBounds", paper.moveOutTube).on("outTopBounds", paper.moveOutTube);
      paper.off(stop, paper.dragEnd).on(stop, paper.dragEnd);
    }

    function finish() {
      if (!active()) return;
      attach();
      tube.rotation = 0;
      // During a paused render the engine may not have seen the transfer angle.
      if (paper.listenDrop) paper.listenRotationDrop();
      paper.execute(NBCommand.CALCULATE_DRAG_RECT, {hitObj: tube, target: paper, bounds: "local", type: 0});
      NBDrag.addDrag(paper);
      NBDrag.addDrag(tube);
      if (dial) dial.visible = dialWasVisible;
      paper.lumenLoading = false;
      clearTimeout(loadingState.timeout);
      loading = undefined;
    }

    loadingState.timeline = new TimelineMax()
      .to(paper, .5, {x: mouth.x, y: mouth.y, rotation: 0})
      .to(paper, .8, {x: bottom.x, y: bottom.y, onComplete: attach})
      .to(tube, 1.1, {rotation: 0, onComplete: finish});
    loadingState.timeout = setTimeout(() => {
      if (!active()) return;
      loadingState.timeline.kill();
      finish();
    }, 4200);
  }

  function snap() {
    if (!paper.isDragging || loading || paper.isEmpty()) return;
    const canvasWidth = main.canvas.getBoundingClientRect().width;
    const scale = Math.hypot(paper.worldTransform.a, paper.worldTransform.b) * canvasWidth / main.W;
    if (!(scale > 0)) return;
    let nearest;
    let distance = Math.min(60, Math.max(26, 135 * scale)) / scale;
    for (const tube of view.eqChildren) {
      if (!canLoad(tube)) continue;
      const mouth = paper.toLocal(tube.getPutMedicinePoint());
      const x = Math.max(0, Math.min(mouth.x, paper.medicine.x));
      const gap = Math.hypot(mouth.x - x, mouth.y);
      if (gap <= distance) {
        distance = gap;
        nearest = tube;
      }
    }
    if (nearest) insert(nearest);
  }

  // NB can attach the paper on pointer release without ever taking the near-mouth
  // drag path. Route both events through the same complete loading animation.
  const nativeHits = paper.listeners("hitted");
  function releaseHit(event) {
    if (isTestTube(event?.hitObj)) {
      if (!event.dragObj || event.dragObj === paper) insert(event.hitObj);
    } else for (const listener of nativeHits) listener.call(paper, event);
  }
  for (const listener of nativeHits) paper.off("hitted", listener);
  paper.on("hitted", releaseHit).on("dragMove", snap).on(stop, snap);
  return () => {
    paper.off("hitted", releaseHit).off("dragMove", snap).off(stop, snap);
    for (const listener of nativeHits) paper.on("hitted", listener);
    if (loading) {
      clearTimeout(loading.timeout);
      loading.timeline.kill();
      loading = undefined;
    }
    paper.lumenLoading = false;
    paper.hitArea = previousArea;
  };
}
