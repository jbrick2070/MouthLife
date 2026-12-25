// Shared by dev and the packaged test build. The harness owns the browser, check names,
// screenshot directory and controller simulation. Each round closes its own contexts.
export function createHomeRounds({ openPage, waitFor, xrFrames, q2, shoot, check, press, checkClean, until }) {
  // The opening takes no press while it is dark, so a press waits until the story card can be read, as a player would.
  const cardUp = (page, what) => waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.cardReadable === true, null, `${what}: the story card can be read`, 15000);

  async function prologueRound(browser, url, label, { injectIwer = false } = {}) {
    const target = injectIwer ? url : `${url}?iwer=1`;
    const { ctx, page, errors, offDevice } = await openPage(browser, target, { injectIwer, prologue: true });
    try {
      if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prewarmState?.state === 'done', null, `${label}: preview prewarm done`, 20000);
      await page.locator('#quest-enter-vr').click();
      const entered = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.mode === 'immersive-vr' && window.__MOUTHLIFE_QUEST__?.prologueState?.active === true && window.__MOUTHLIFE_QUEST__?.xrFrames >= 6,
        null,
        `${label}: first Enter VR opens Prologue`,
        20000,
      );
      const propsLoaded = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.prologueState?.hasSampleProps === true,
        null,
        `${label}: Prologue Meshy sample props loaded`,
        12000,
      );
      await xrFrames(page, 6);
      const snap = await q2(page, () => ({
        p: window.__MOUTHLIFE_QUEST__.prologueState,
        b: window.__MOUTHLIFE_QUEST__.drawBudget,
      }));
      await shoot(page, 'h3-prologue-beat0');
      check(
        `${label}: Prologue opens on beat 0 with sample props, <= 110 calls, <= 250k tris, <= 55 programs`,
        entered && propsLoaded && snap.p.beat === 0 && snap.b.calls <= 110 && snap.b.triangles <= 250000 && snap.b.programs <= 55,
        JSON.stringify({ beat: snap.p.beat, hasSampleProps: snap.p.hasSampleProps, budget: snap.b }),
      );

      // Grab crystal with right controller squeeze, pass to left hand, release.
      const cryPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.prologueState.crystal);
      let grabbedRight = false;
      let passedLeft = false;
      if (cryPt) {
        await q2(page, (pt) => {
          const d = window.__MOUTHLIFE_IWER__;
          d.primaryInputMode = 'controller';
          d.controllers.right.position.set(pt.x, pt.y, pt.z);
          d.controllers.right.updateButtonValue('squeeze', 0);
        }, cryPt);
        await xrFrames(page, 4);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('squeeze', 1));
        grabbedRight = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.crystalHeldBy === 'right', null, `${label}: crystal grabbed by right hand`, 4000);
        const cryPt2 = await q2(page, () => window.__MOUTHLIFE_QUEST__.prologueState.crystal);
        if (cryPt2) {
          await q2(page, (pt) => {
            const d = window.__MOUTHLIFE_IWER__;
            d.controllers.left.position.set(pt.x, pt.y, pt.z);
            d.controllers.left.updateButtonValue('squeeze', 0);
          }, cryPt2);
          await xrFrames(page, 3);
          await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('squeeze', 1));
          passedLeft = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.crystalHeldBy === 'left', null, `${label}: crystal passed to left hand`, 4000);
        }
        await q2(page, () => {
          window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('squeeze', 0);
          window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('squeeze', 0);
        });
        await xrFrames(page, 4);
      }
      check(`${label}: crystal grabs and passes between hands`, grabbedRight && passedLeft, JSON.stringify({ grabbedRight, passedLeft }));

      // Advance to beat 1 (Mohs samples), point & select sample 0 (gold), then finish beats 2 -> 3 -> Home.
      await cardUp(page, label);
      await press(page, 'right', 'a-button');
      const atBeat1 = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.beat === 1, null, `${label}: advances to beat 1`, 4000);
      await xrFrames(page, 4);
      const goldPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.prologueState.samples[0]);
      let goldSelected = false;
      if (goldPt) {
        await q2(page, (pt) => {
          const d = window.__MOUTHLIFE_IWER__;
          d.controllers.right.position.set(0, 1.45, -0.05);
          const dx = pt.x, dy = pt.y - 1.45, dz = pt.z + 0.05;
          const yaw = Math.atan2(-dx, -dz);
          const pitch = Math.atan2(dy, Math.max(1e-6, Math.hypot(dx, dz)));
          const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
          const cx = Math.cos(pitch * 0.5), sx = Math.sin(pitch * 0.5);
          d.controllers.right.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
        }, goldPt);
        await xrFrames(page, 4);
        await press(page, 'right', 'trigger');
        goldSelected = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.selectedSample === 0, null, `${label}: selects gold sample on beat 1`, 4000);
      }
      // The crystal and its atoms change with each part; every part stays inside the budget.
      const budgets = [await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget)];
      for (let beat = 2; beat <= 3; beat++) {
        await press(page, 'right', 'a-button');
        await xrFrames(page, 3);
        budgets.push(await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget));
      }
      check(
        `${label}: parts 2 to 4 stay <= 110 calls, <= 250k tris, <= 55 programs`,
        budgets.every((b) => b.calls <= 110 && b.triangles <= 250000 && b.programs <= 55),
        JSON.stringify(budgets),
      );
      await press(page, 'right', 'a-button'); // Finish -> Home
      const finishedToHome = await waitFor(
        page,
        // Until its sky is there Home stays dark, and a press does nothing.
        () => window.__MOUTHLIFE_QUEST__?.prologueState?.active === false && window.__MOUTHLIFE_QUEST__?.homeState?.active === true && window.__MOUTHLIFE_QUEST__.homeState.awaitsSky === false && window.__MOUTHLIFE_QUEST__?.prologueState?.hasSeenIntro === true,
        null,
        `${label}: finishing prologue opens Home and persists hasSeenCosmicIntro`,
        6000,
      );
      check(`${label}: beat 1 sample selection and Finish -> Home`, atBeat1 && goldSelected && finishedToHome, JSON.stringify({ atBeat1, goldSelected, finishedToHome }));

      // Replay intro from Home -> Skip returns Home.
      await xrFrames(page, 6);
      const replayPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.buttons.replay);
      let replayOk = false;
      if (replayPt) {
        await q2(page, (pt) => {
          const d = window.__MOUTHLIFE_IWER__;
          d.primaryInputMode = 'controller';
          // Park left controller safely behind viewer so its ray never hits another card before right ray.
          d.controllers.left.position.set(-0.5, 1.1, 0.3);
          d.controllers.left.quaternion.set(0, 0, 0, 1);
          d.controllers.right.position.set(0, 1.45, -0.05);
          const dx = pt.x, dy = pt.y - 1.45, dz = pt.z + 0.05;
          const yaw = Math.atan2(-dx, -dz);
          const pitch = Math.atan2(dy, Math.max(1e-6, Math.hypot(dx, dz)));
          const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
          const cx = Math.cos(pitch * 0.5), sx = Math.sin(pitch * 0.5);
          d.controllers.right.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
        }, replayPt);
        await xrFrames(page, 6);
        await press(page, 'right', 'trigger');
        const reopened = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prologueState?.active === true, null, `${label}: Replay intro opens Prologue`, 5000);
        await cardUp(page, `${label}: replayed`);
        await press(page, 'right', 'b-button');
        const skippedBack = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.homeState?.active === true, null, `${label}: Skip returns Home`, 5000);
        replayOk = reopened && skippedBack;
      }
      check(`${label}: Replay intro from Home and Skip back to Home`, replayOk);
      checkClean(label, errors, offDevice);
    } finally {
      await ctx.close();
    }

    // Reduce Motion: crystal holds still and Skip exits cleanly.
    const rmTarget = injectIwer ? url : `${url}?iwer=1`;
    const { ctx: rmCtx, page: rmPage, errors: rmErrors, offDevice: rmOff } = await openPage(browser, rmTarget, { injectIwer, prologue: true, still: true });
    try {
      if (!(await waitFor(rmPage, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} rm: page ready`))) return;
      await waitFor(rmPage, () => window.__MOUTHLIFE_QUEST__?.prewarmState?.state === 'done', null, `${label} rm: prewarm done`, 20000);
      await rmPage.locator('#quest-enter-vr').click();
      await waitFor(rmPage, () => window.__MOUTHLIFE_QUEST__?.prologueState?.active === true && window.__MOUTHLIFE_QUEST__?.xrFrames >= 6, null, `${label} rm: enters Prologue`, 20000);
      const c0 = await q2(rmPage, () => window.__MOUTHLIFE_QUEST__.prologueState.crystal);
      await xrFrames(rmPage, 15);
      const c1 = await q2(rmPage, () => window.__MOUTHLIFE_QUEST__.prologueState.crystal);
      const stillOk = Boolean(c0 && c1 && Math.abs(c1.y - c0.y) < 1e-4);
      await cardUp(rmPage, `${label} rm`);
      await press(rmPage, 'right', 'b-button');
      const rmSkipped = await waitFor(rmPage, () => window.__MOUTHLIFE_QUEST__?.homeState?.active === true, null, `${label} rm: Skip -> Home`, 5000);
      check(`${label}: Reduce Motion holds crystal still and Skip opens Home`, stillOk && rmSkipped, JSON.stringify({ c0, c1, rmSkipped }));
      checkClean(`${label} rm`, rmErrors, rmOff);
    } finally {
      await rmCtx.close();
    }
  }

  async function homeRound(browser, url, label, { injectIwer = false } = {}) {
    const target = injectIwer ? url : `${url}?iwer=1`;
    const { ctx, page, errors, offDevice } = await openPage(browser, target, { injectIwer, home: true });
    try {
      if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prewarmState?.state === 'done', null, `${label}: preview prewarm done`, 20000);
      const warmedPrograms = await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.programIds.length);
      await page.locator('#quest-enter-vr').click();
      const enteredHome = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.mode === 'immersive-vr' && window.__MOUTHLIFE_QUEST__?.homeState?.active === true && window.__MOUTHLIFE_QUEST__?.xrFrames >= 6,
        null,
        `${label}: entering VR opens Home in orbit`,
        20000,
      );
      const propsLoaded = await waitFor(
        page,
        // The marker models too: their pictures are part of the budget and of the memory baseline below.
        () => window.__MOUTHLIFE_QUEST__?.homeState?.hasRoomProps === true && window.__MOUTHLIFE_QUEST__.homeState.hasMarkerModels === true && window.__MOUTHLIFE_QUEST__.homeState.awaitsSky === false,
        null,
        `${label}: Home Meshy room props and marker models loaded`,
        12000,
      );
      await xrFrames(page, 6);
      const homeSnap = await q2(page, () => ({
        home: window.__MOUTHLIFE_QUEST__.homeState,
        budget: window.__MOUTHLIFE_QUEST__.drawBudget,
        programNames: window.__MOUTHLIFE_QUEST__.prewarmState?.programNames ?? [],
      }));
      await shoot(page, 'h2-home-orbit');
      check(
        `${label}: Home opens with 6 pins >= 7 cm apart, room props, <= 110 calls, <= 250k tris, <= 55 programs`,
        enteredHome &&
          propsLoaded &&
          homeSnap.home.pinCount === 6 &&
          homeSnap.home.minPinSpacingM >= 0.07 &&
          homeSnap.budget.calls <= 110 &&
          homeSnap.budget.triangles <= 250000 &&
          homeSnap.budget.programs <= 55,
        JSON.stringify({
          home: { pinCount: homeSnap.home.pinCount, minPinSpacingM: homeSnap.home.minPinSpacingM, hasRoomProps: homeSnap.home.hasRoomProps, hasMarkerModels: homeSnap.home.hasMarkerModels },
          budget: homeSnap.budget,
          prewarmPrograms: homeSnap.programNames.length,
          ...(homeSnap.budget.programs > 55 ? { extraPrograms: homeSnap.programNames.slice(55) } : {}),
        }),
      );
      check(
        `${label}: opening Home links no new program`,
        homeSnap.budget.programs <= warmedPrograms,
        JSON.stringify({ warmedPrograms, inHome: homeSnap.budget.programs }),
      );

      // The balloon sets off 6 s after Home opens and takes 26 s to pass (config/homeBalloon.ts).
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.homeState?.balloon?.out === true, null, `${label}: the balloon comes`, 30000);
      await xrFrames(page, 3);
      const passing = await q2(page, () => ({ balloon: window.__MOUTHLIFE_QUEST__.homeState.balloon, budget: window.__MOUTHLIFE_QUEST__.drawBudget }));
      await shoot(page, 'h2-home-balloon');
      check(
        `${label}: the balloon passes 6 to 32 s after Home opens, 6 m or more away, <= 110 calls, <= 250k tris, <= 55 programs`,
        passing.balloon.out &&
          passing.balloon.sec >= 6 &&
          passing.balloon.sec <= 32 &&
          passing.balloon.distM >= 6 &&
          passing.budget.calls <= 110 &&
          passing.budget.triangles <= 250000 &&
          passing.budget.programs <= 55 &&
          passing.budget.programs <= warmedPrograms,
        JSON.stringify({ ...passing, warmedPrograms, without: homeSnap.budget }),
      );

      const aimCtrlAt = async (pt, from = { x: 0, y: 1.45, z: -0.05 }) => {
        await q2(page, ({ targetPt, hand }) => {
          const d = window.__MOUTHLIFE_IWER__;
          const { x: hx, y: hy, z: hz } = hand;
          d.primaryInputMode = 'controller';
          d.controllers.right.position.set(hx, hy, hz);
          const dx = targetPt.x - hx;
          const dy = targetPt.y - hy;
          const dz = targetPt.z - hz;
          const yaw = Math.atan2(-dx, -dz);
          const pitch = Math.atan2(dy, Math.max(1e-6, Math.hypot(dx, dz)));
          const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
          const cx = Math.cos(pitch * 0.5), sx = Math.sin(pitch * 0.5);
          d.controllers.right.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
        }, { targetPt: pt, hand: from });
      };
      const triggerCtrl = async () => {
        await xrFrames(page, 4);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
        await xrFrames(page, 4);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0));
        await xrFrames(page, 4);
      };
      const openHomeFromPause = async () => {
        await q2(page, () => {
          const d = window.__MOUTHLIFE_IWER__;
          d.primaryInputMode = 'controller';
          d.controllers.left.updateAxes('thumbstick', 0, 0);
        });
        // A city's clock starts once it has warmed up, a few frames after arriving and never the same number. A stick
        // that is already down then is ignored until it is let go (QuestInput.releaseAll), so the hold starts after that.
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.sim?.paused === false, null, `${label}: the city's clock runs`);
        await xrFrames(page, 3);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 1));
        const paused = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.finale?.card === 'pause', null, `${label}: Pause opened`, 6000);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 0));
        if (!paused) return { ok: false, reason: 'pause not opened' };
        await page.waitForTimeout(400);
        const info = await q2(page, () => ({
          buttons: window.__MOUTHLIFE_QUEST__.finale.buttons ?? [],
          selected: window.__MOUTHLIFE_QUEST__.finale.selected,
          card: window.__MOUTHLIFE_QUEST__.finale.card,
        }));
        const idx = info.buttons.findIndex((b) => String(b).toLowerCase().includes('home'));
        if (idx < 0) return { ok: false, reason: 'no home button', info };
        let sel = info.selected;
        for (let step = 0; step < info.buttons.length + 2 && sel !== idx; step++) {
          const prev = sel;
          await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateAxes('thumbstick', 0, 1));
          await until(
            async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.finale.selected)) !== prev,
            600,
          );
          await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateAxes('thumbstick', 0, 0));
          await xrFrames(page, 6);
          sel = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale.selected);
        }
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('a-button', 1));
        await xrFrames(page, 4);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('a-button', 0));
        const ok = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.homeState?.active === true && window.__MOUTHLIFE_QUEST__.homeState.awaitsSky === false, null, `${label}: Pause -> Home`, 6000);
        return ok ? { ok: true } : { ok: false, reason: 'home not active after A', idx, sel, buttons: info.buttons };
      };

      const selected = () => q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.selectedWorldId);
      // The globe has stopped when a city pin no longer moves between frames.
      const settleGlobe = () =>
        until(async () => {
          const read = () => q2(page, () => JSON.stringify(window.__MOUTHLIFE_QUEST__.homeState.pins.world_1));
          const was = await read();
          await xrFrames(page, 6);
          return was === (await read());
        }, 6000);
      const turnGlobeTo = async (cid) => {
        for (let i = 0; i < 7 && (await selected()) !== cid; i++) {
          const prev = await selected();
          await q2(page, () => {
            const d = window.__MOUTHLIFE_IWER__;
            d.primaryInputMode = 'controller';
            d.controllers.right.updateAxes('thumbstick', 1, 0);
          });
          await until(async () => (await selected()) !== prev, 1500);
          await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateAxes('thumbstick', 0, 0));
          await page.waitForTimeout(350);
          await xrFrames(page, 3);
        }
        await settleGlobe();
      };

      // Toronto faces the player as Home opens, so Tokyo is round the back.
      const facing = await selected();
      const { farPt, station } = await q2(page, () => ({ farPt: window.__MOUTHLIFE_QUEST__.homeState.pins.world_3, station: window.__MOUTHLIFE_QUEST__.homeState.pins.world_5 }));
      // Aimed from just behind the pin, straight in at the globe, so no pin on this side is in the ray's way. The
      // globe's centre is under the station, which hovers 11 cm over a globe of 32 cm radius and 4 cm forward.
      const centre = { x: station.x, y: station.y - 0.43, z: station.z - 0.04 };
      const behind = { x: farPt.x + (farPt.x - centre.x) * 0.2, y: farPt.y + (farPt.y - centre.y) * 0.2, z: farPt.z + (farPt.z - centre.z) * 0.2 };
      await aimCtrlAt(farPt, behind);
      await triggerCtrl();
      const stillHome = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.active);
      check(
        `${label}: Tokyo's pin cannot be picked while Toronto faces the player`,
        facing === 'world_1' && stillHome && (await selected()) === 'world_1',
        JSON.stringify({ facing, stillHome }),
      );

      const stepped = [];
      for (let i = 0; i < 6; i++) {
        const nextPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.buttons.next);
        if (!nextPt) break;
        await aimCtrlAt(nextPt);
        await triggerCtrl();
        stepped.push(await selected());
      }
      await settleGlobe();
      await shoot(page, 'h2-home-stepped');
      check(`${label}: the info card's next button reaches all six places`, new Set(stepped).size === 6, JSON.stringify(stepped));

      // Reach every city via controller ray+trigger and return via Pause -> Home.
      const reached = [];
      for (const cid of ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue']) {
        await turnGlobeTo(cid);
        const pt = await q2(page, (id) => window.__MOUTHLIFE_QUEST__.homeState.pins[id] ?? null, cid);
        if (!pt) {
          reached.push({ cid, ok: false, reason: 'missing pin' });
          continue;
        }
        await aimCtrlAt(pt);
        await triggerCtrl();
        const arrived = await waitFor(
          page,
          (id) => window.__MOUTHLIFE_QUEST__?.homeState?.active === false && window.__MOUTHLIFE_QUEST__?.cityId === id,
          cid,
          `${label}: travel to ${cid}`,
          8000,
        );
        await xrFrames(page, 6);
        const backRes = await openHomeFromPause();
        reached.push({ cid, ok: arrived && backRes.ok, ...(backRes.ok ? {} : { back: backRes }) });
      }
      check(
        `${label}: every city (5 campaign + pulp_rescue) reachable by controller ray and returns via Pause -> Home`,
        reached.every((r) => r.ok),
        JSON.stringify(reached),
      );

      // Bare-hand direct ray-pinch on Home pin (`world_1`).
      const w1Pt = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.pins.world_1 ?? null);
      let handTravelOk = false;
      if (w1Pt) {
        await q2(page, (targetPt) => {
          const d = window.__MOUTHLIFE_IWER__;
          d.primaryInputMode = 'hand';
          d.hands.right.poseId = 'point';
          d.hands.right.setPinchValueImmediate(0);
          const hx = 0.0, hy = 1.45, hz = -0.05;
          d.hands.right.position.set(hx, hy, hz);
          const dx = targetPt.x - hx, dy = targetPt.y - hy, dz = targetPt.z - hz;
          const yaw = Math.atan2(-dx, -dz);
          const pitch = Math.atan2(dy, Math.max(1e-6, Math.hypot(dx, dz)));
          const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
          const cx = Math.cos(pitch * 0.5), sx = Math.sin(pitch * 0.5);
          d.hands.right.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
        }, w1Pt);
        await xrFrames(page, 5);
        await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1));
        handTravelOk = await waitFor(
          page,
          () => window.__MOUTHLIFE_QUEST__?.homeState?.active === false && window.__MOUTHLIFE_QUEST__?.cityId === 'world_1',
          null,
          `${label}: bare-hand ray-pinch enters world_1`,
          6000,
        );
        await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
      }
      check(`${label}: bare-hand ray-pinch travels from Home to world_1`, handTravelOk);

      // 10 Home <-> city round trips: verify GPU memory returns to baseline.
      await xrFrames(page, 6);
      const memBefore = await q2(page, () => window.__MOUTHLIFE_QUEST__.memory);
      let tripsOk = true;
      for (let i = 0; i < 10; i++) {
        const toHome = await openHomeFromPause();
        const back = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.buttons.travel);
        if (!toHome.ok || !back) {
          tripsOk = false;
          break;
        }
        await aimCtrlAt(back);
        await triggerCtrl();
        const toCity = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.homeState?.active === false, null, `${label}: trip ${i} back to city`, 6000);
        if (!toCity) {
          tripsOk = false;
          break;
        }
        await xrFrames(page, 3);
      }
      await xrFrames(page, 6);
      const memAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.memory);
      check(
        `${label}: GPU memory returns after 10 Home round trips`,
        tripsOk && memAfter.geometries <= memBefore.geometries + 2 && memAfter.textures <= memBefore.textures + 2,
        JSON.stringify({ tripsOk, memBefore, memAfter }),
      );

      checkClean(label, errors, offDevice);
    } finally {
      await ctx.close();
    }
  }

  return { prologueRound, homeRound };
}
