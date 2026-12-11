package com.luckylab.tests;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public final class SmokeTest extends Instrumentation {
    private WebView webView;
    private boolean checkShake;
    private final ArrayList<String> passed = new ArrayList<>();

    @Override
    public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        checkShake = "true".equals(arguments.getString("shakeTest"));
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        try {
            Activity activity = startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName("com.luckylab.app", "com.luckylab.app.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(() -> webView = findWebView(activity.getWindow().getDecorView()));
            if (webView == null) throw new AssertionError("Native WebView is missing");
            await("document.querySelector('#draw-button') !== null");
            if (checkShake) {
                evaluate("window.shakeSamples=0;const handle=window.onLuckyLabMotion;window.onLuckyLabMotion=(...args)=>{window.shakeSamples++;handle(...args)};import('./machine.js').then(({LotteryMachine})=>{const apply=LotteryMachine.prototype.applyShake;LotteryMachine.prototype.applyShake=function(...args){const b=this.balls[0],v=[b.vx,b.vy,b.vz];apply.call(this,...args);if(b.vx!==v[0]||b.vy!==v[1]||b.vz!==v[2])window[this.mixing?'drawMoved':'idleMoved']=true}});true");
                await("window.idleMoved===true && !document.querySelector('#draw-button').disabled");
                evaluate("document.querySelector('#draw-button').click();true");
                await("window.drawMoved===true");
                evaluate("location.hash='history';true");
                await("document.querySelector('.archive-meta')!==null");
                Thread.sleep(300);
                evaluate("window.finishedSamples=window.shakeSamples;true");
                Thread.sleep(500);
                check("sensor-stopped-off-draw-page", "window.finishedSamples===window.shakeSamples");
                result.putString("result", "PASS");
                finish(Activity.RESULT_OK, result);
                return;
            }
            evaluate("localStorage.removeItem('lucky-saved-v1'); localStorage.removeItem('lucky-custom-v1'); localStorage.removeItem('lucky-loyal-v1'); true");
            reload();
            await("document.querySelector('#draw-button') !== null");
            check("single-draw-home", "document.querySelectorAll('nav a').length===5 && document.querySelector('nav a.active').dataset.page==='draw' && document.querySelector('.draw-card-top h1').textContent==='행운의 번호를 골라보세요' && !document.querySelector('.topbar,.recent-section,.latest-panel') && !document.querySelector('#loyal-banner').hidden");
            check("draw-method-labels", "[...document.querySelectorAll('.draw-method button')].map(b=>b.textContent).join('/')==='자동/빠른 자동/수동' && !document.querySelector('.draw-intro>p,.machine-caption')");
            checkResponsiveLayouts();
            check("default-six", "document.querySelector('#draw-count').value==='6' && document.querySelector('[data-count-step=\"1\"]').disabled");
            evaluate("document.querySelector('[data-method=quick]').click(); document.querySelector('#draw-button').click(); true");
            await("!document.querySelector('#result-actions').hidden");
            check("quick-draw-six", "new Set([...document.querySelectorAll('#number-slots .revealed')].map(e=>e.textContent)).size===6 && document.querySelector('#manual-stage').hidden");
            evaluate("document.querySelector('[data-method=auto]').click(); true");
            evaluate("document.querySelector('#draw-count').value=7;document.querySelector('#draw-count').dispatchEvent(new Event('change',{bubbles:true}));true");
            check("reject-seven-balls", "document.querySelector('#draw-count').value==='6' && document.querySelectorAll('#number-slots .ball').length===6");
            check("offline-launch", "window.isSecureContext && typeof crypto.randomUUID === 'function'");
            evaluate("document.querySelector('[data-action=loyal-open]').click(); true");
            await("document.querySelector('#loyal-dialog').open");
            evaluate("[3,3,12,23,34,45].forEach((n,i)=>document.querySelector('#loyal-form').elements['pick'+(i+1)].value=n); document.querySelector('#loyal-form').requestSubmit(); true");
            check("reject-duplicate-fixed-pick", "document.querySelector('#loyal-dialog').open && !localStorage.getItem('lucky-loyal-v1') && document.querySelector('#loyal-error').textContent.includes('서로 다른')");
            evaluate("[45,34,23,12,8,3].forEach((n,i)=>document.querySelector('#loyal-form').elements['pick'+(i+1)].value=n); document.querySelector('#loyal-form').requestSubmit(); true");
            check("register-sorted-fixed-pick", "JSON.stringify(JSON.parse(localStorage.getItem('lucky-loyal-v1'))) === '[3,8,12,23,34,45]' && document.querySelectorAll('.loyal-balls .ball').length === 6 && !document.querySelector('#loyal-dialog').open");
            check("compact-fixed-pick-banner", "(() => { const row=document.querySelector('.loyal-balls'),ball=row.firstElementChild.getBoundingClientRect(),height=document.querySelector('#loyal-banner').offsetHeight; if (!matchMedia('(min-width:600px) and (min-height:480px)').matches) return height<=86; return Math.abs(ball.width-Math.min(row.clientWidth*.094,102.4))<1 && Math.abs(ball.width-ball.height)<1 && height<=ball.height+57; })()");
            evaluate("document.querySelector('#draw-button').click(); true");
            evaluate("document.querySelector('[data-action=loyal-open]').click(); true");
            await("document.querySelector('#loyal-dialog').open");
            evaluate("document.querySelector('#loyal-form').elements.pick1.value='4'; document.querySelector('#loyal-form').requestSubmit(); true");
            check("fixed-pick-edit-preserves-drawing", "document.querySelector('#draw-button').disabled && document.querySelector('.loyal-balls').textContent.startsWith('4')");
            await("document.querySelector('#result-actions') !== null && !document.querySelector('#result-actions').hidden");
            check("draw-six-unique", "(() => { const n=[...document.querySelectorAll('#number-slots .ball')].map(e=>+e.textContent); return n.length===6 && new Set(n).size===6 && n.every(v=>v>=1 && v<=45); })()");
            check("billiard-number-faces", "document.querySelectorAll('#number-slots .ball-number').length === 6");
            evaluate("document.querySelector('[data-action=save]').click(); true");
            check("save-local", "JSON.parse(localStorage.getItem('lucky-saved-v1')).length === 1");
            reload();
            await("document.querySelector('#saved-count')?.textContent === '1'");
            check("fixed-pick-relaunch-persistence", "[...document.querySelectorAll('.loyal-balls .ball')].map(e=>+e.textContent).join(',') === '4,8,12,23,34,45'");
            evaluate("location.hash='saved'; true");
            await("document.querySelector('.saved-card') !== null");
            check("save-relaunch-persistence", "document.querySelectorAll('.saved-balls .ball').length === 6");
            evaluate("document.querySelector('[data-copy-id]').click(); true");
            Thread.sleep(300);
            AtomicReference<String> clipboardText = new AtomicReference<>();
            runOnMainSync(() -> {
                ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard.hasPrimaryClip()) clipboardText.set(clipboard.getPrimaryClip().getItemAt(0).getText().toString());
            });
            if (clipboardText.get() == null || !clipboardText.get().matches("[0-9, ]+")) throw new AssertionError("Native clipboard copy failed");
            passed.add("native-clipboard");
            evaluate("location.hash='history'; true");
            await("document.querySelector('#history-search') !== null");
            evaluate("document.querySelector('#history-search').value='1250'; document.querySelector('#history-search').dispatchEvent(new Event('input',{bubbles:true})); true");
            check("archive-search", "document.querySelectorAll('#history-rows .history-entry').length === 1 && document.querySelector('#history-rows').textContent.includes('2026.11.14')");
            for (int width : new int[] {320, 360, 390, 412}) {
                runOnMainSync(() -> webView.setLayoutParams(new FrameLayout.LayoutParams((int) (width * activity.getResources().getDisplayMetrics().density), ViewGroup.LayoutParams.MATCH_PARENT)));
                await("Math.abs(innerWidth - " + width + ") <= 1");
                check("archive-no-horizontal-overflow-" + width, "document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.history-entry-balls .ball')].every(e=>e.getBoundingClientRect().right <= innerWidth && e.getBoundingClientRect().left >= 0)");
            }
            runOnMainSync(() -> webView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)));
            check("fixed-pick-visible-on-archive", "document.querySelectorAll('.loyal-balls .ball').length === 6");
            check("fixed-pick-fills-banner", "(() => { const row=document.querySelector('.loyal-balls').getBoundingClientRect(), balls=document.querySelectorAll('.loyal-balls .ball'); return Math.abs(balls[0].getBoundingClientRect().left-row.left)<2 && Math.abs(balls[5].getBoundingClientRect().right-row.right)<2 && row.width/document.querySelector('.loyal-control').clientWidth>.85; })()");
            evaluate("document.querySelector('nav [href=\"#spots\"]').click(); true");
            await("document.querySelectorAll('.atlas-stores li').length === 20");
            check("nationwide-map", "document.querySelectorAll('.province').length===17 && document.querySelectorAll('.province-label').length===17 && document.documentElement.scrollWidth<=innerWidth");
            check("map-at-top-without-banner", "document.querySelector('#loyal-banner').hidden && !document.querySelector('.topbar') && document.querySelector('.atlas-map').getBoundingClientRect().width >= innerWidth * .9 && document.querySelector('.atlas-ranking').getBoundingClientRect().top >= document.querySelector('.atlas-map').getBoundingClientRect().bottom");
            evaluate("window.scrollTo(0,60);window.beforePick=scrollY;true");
            evaluate("document.querySelector('.province[data-region=서울]').dispatchEvent(new MouseEvent('click',{bubbles:true})); true");
            check("region-selection-keeps-scroll", "Math.abs(scrollY-window.beforePick)<2");
            check("map-switches-to-seoul-districts", "document.querySelector('.atlas-map').getAttribute('aria-label')==='서울 상세 지도' && document.querySelectorAll('.district-shape').length===25 && document.querySelectorAll('.atlas-pin,.atlas-cluster').length>0");
            check("map-selects-seoul", "document.querySelector('.atlas-list-head h2').textContent==='서울 판매점' && document.querySelector('.atlas-store-select').textContent==='스파' && document.querySelector('.atlas-wins b').textContent==='1등 54건'");
            evaluate("document.querySelector('[data-prize=\"2\"]').click(); document.querySelector('.atlas-more').click(); true");
            check("second-prize-regional-order-and-pagination", "(() => { const rows=[...document.querySelectorAll('.atlas-stores li')]; const counts=rows.map(el=>+el.querySelector('.atlas-wins b').textContent.match(/(\\d+)건/)[1]); return rows.length===40 && rows.every(el=>el.querySelector('.atlas-shop small').textContent.startsWith('서울 ')) && counts.every((n,i)=>!i || counts[i-1]>=n); })()");
            evaluate("location.hash='stats'; true");
            await("document.querySelector('#stats-range') !== null");
            evaluate("document.querySelector('#stats-range').value='10'; document.querySelector('#stats-range').dispatchEvent(new Event('change',{bubbles:true})); true");
            check("recent-ten-statistics", "document.querySelector('.frequency-panel').textContent.includes('총 60개') && document.querySelectorAll('.stat-frequency').length===45");
            runOnMainSync(activity::onBackPressed);
            await("location.hash === '#draw'");
            passed.add("native-back-navigation");
            evaluate("document.querySelector('[data-action=loyal-open]').click(); true");
            await("document.querySelector('#loyal-dialog').open");
            runOnMainSync(activity::onBackPressed);
            await("!document.querySelector('#loyal-dialog').open");
            passed.add("native-back-closes-fixed-pick-dialog");
            evaluate("location.hash='history';true");
            await("document.querySelector('.history-panel')!==null");
            evaluate("document.querySelector('.archive-meta [data-action=add]').click(); true");
            await("document.querySelector('#add-dialog').open");
            evaluate("(() => { const f=document.querySelector('#add-form'); f.elements.round.value='1254'; f.elements.date.value='2002-12-07'; f.elements.numbers.value='1,1,2,3,4,5'; f.elements.bonus.value='7'; f.requestSubmit(); return true; })()");
            check("reject-duplicate-numbers", "document.querySelector('#add-dialog').open && document.querySelector('#form-error').textContent.includes('서로 다른')");
            evaluate("document.querySelector('#add-form').elements.numbers.value='1,2,3,4,5,6'; document.querySelector('#add-form').requestSubmit(); true");
            await("!document.querySelector('#add-dialog').open");
            check("add-draw-updates-statistics", "JSON.parse(localStorage.getItem('lucky-custom-v1')).length === 1 && document.querySelector('.archive-meta').textContent.includes('1,254')");
            reload();
            await("document.querySelector('.archive-meta')?.textContent.includes('1,254')");
            passed.add("custom-draw-relaunch-persistence");
            evaluate("location.hash='home';true");
            await("location.hash==='#draw' && document.querySelector('#draw-count')!==null");
            evaluate("for(let i=0;i<8;i++) document.querySelector('[data-count-step=\"-1\"]').click();true");
            check("minimum-one", "document.querySelector('#draw-count').value==='1' && document.querySelector('[data-count-step=\"-1\"]').disabled");
            evaluate("document.querySelector('#draw-count').value='1'; document.querySelector('#draw-count').dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('#draw-button').click(); true");
            await("!document.querySelector('#result-actions').hidden");
            check("single-number-draw", "document.querySelectorAll('#number-slots .ball').length === 1 && +document.querySelector('#number-slots .ball').textContent >= 1 && +document.querySelector('#number-slots .ball').textContent <= 45");
            evaluate("document.querySelector('[data-action=save]').click(); true");
            check("save-one-number", "JSON.parse(localStorage.getItem('lucky-saved-v1')).some(s=>s.numbers.length===1)");
            evaluate("document.querySelector('#draw-count').value='3'; document.querySelector('#draw-count').dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('[data-method=manual]').click(); document.querySelector('#draw-button').click(); true");
            await("document.querySelectorAll('#manual-grid .mystery-ball').length === 45 && !document.querySelector('#manual-stage').hidden");
            check("manual-board-forty-five-unique-hidden-numbers", "(() => { const buttons=[...document.querySelectorAll('.mystery-ball')]; const n=buttons.map(e=>+e.querySelector('.ball-number').textContent); return new Set(n).size===45 && n.every(v=>v>=1&&v<=45) && buttons.every(e=>e.getAttribute('aria-label').startsWith('숨겨진 공') && e.querySelector('.mystery-orb').getAttribute('aria-hidden')==='true') && document.querySelectorAll('.is-revealed').length===0; })()");
            runOnMainSync(activity::onBackPressed);
            await("document.querySelector('#manual-stage').hidden && !document.querySelector('#draw-button').disabled");
            passed.add("native-back-returns-to-draw-settings");
            evaluate("document.querySelector('#draw-button').click(); true");
            await("document.querySelectorAll('#manual-grid .mystery-ball').length === 45 && !document.querySelector('#manual-stage').hidden");
            evaluate("document.querySelector('[data-ball-index=\"0\"]').click(); document.querySelector('[data-ball-index=\"0\"]').click(); true");
            check("manual-reveal-once", "document.querySelectorAll('.mystery-ball.is-revealed').length === 1 && document.querySelectorAll('#number-slots .ball:not(.empty)').length === 1");
            evaluate("document.querySelector('[data-ball-index=\"20\"]').click(); document.querySelector('[data-ball-index=\"44\"]').click(); true");
            await("!document.querySelector('#result-actions').hidden");
            check("manual-draw-exact-count-and-stop", "(() => { const n=[...document.querySelectorAll('#number-slots .ball')].map(e=>+e.textContent); const chosen=[...document.querySelectorAll('.mystery-ball.is-revealed .ball-number')].map(e=>+e.textContent).sort((a,b)=>a-b); return n.length===3 && new Set(n).size===3 && JSON.stringify(n)===JSON.stringify(chosen) && document.querySelectorAll('.mystery-ball:disabled').length===45; })()");
            evaluate("document.querySelector('[data-action=save]').click(); true");
            check("save-manual-three-number-pick", "JSON.parse(localStorage.getItem('lucky-saved-v1')).some(s=>s.mode==='manual'&&s.numbers.length===3)");
            reload();
            await("document.querySelector('#saved-count')?.textContent === '3'");
            check("mixed-count-picks-survive-relaunch", "JSON.parse(localStorage.getItem('lucky-saved-v1')).map(s=>s.numbers.length).sort((a,b)=>a-b).join(',') === '1,3,6'");
            evaluate("document.querySelector('[data-action=loyal-open]').click(); true");
            await("document.querySelector('#loyal-dialog').open");
            evaluate("document.querySelector('[data-action=loyal-clear]').click(); true");
            check("unregister-fixed-pick", "document.querySelector('.loyal-invitation') !== null && JSON.parse(localStorage.getItem('lucky-loyal-v1')) === null");
            evaluate("localStorage.removeItem('lucky-saved-v1'); localStorage.removeItem('lucky-custom-v1'); localStorage.removeItem('lucky-loyal-v1'); location.hash='home'; true");
            reload();
            await("document.querySelector('#draw-button') !== null");
            result.putString("result", "PASS");
            result.putStringArrayList("checks", passed);
            finish(Activity.RESULT_OK, result);
        } catch (Throwable error) {
            result.putString("result", "FAIL");
            result.putString("error", error.toString());
            try { result.putString("page", evaluate("JSON.stringify({url:location.href,viewport:[innerWidth,innerHeight,document.documentElement.scrollWidth],geometry:[...document.querySelectorAll('nav a,#machine,.machine-wrap')].map(el=>[el.nodeName,el.className,el.getBoundingClientRect().toJSON(),el.scrollWidth]),secure:isSecureContext,uuid:typeof crypto.randomUUID})")); } catch (Throwable ignored) {}
            result.putStringArrayList("checks", passed);
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void checkResponsiveLayouts() throws Exception {
        evaluate("window.probe=document.createElement('iframe'); probe.style.cssText='position:fixed;top:0;left:0;border:0;z-index:30';probe.style.visibility='hidden';probe.src=location.pathname+'#draw';document.body.append(probe);true");
        await("!!probe.contentDocument?.querySelector('#machine') && probe.contentDocument.styleSheets.length>=4 && [...probe.contentDocument.styleSheets].every(sheet=>!!sheet.cssRules.length)");
        for (int[] size : new int[][] {{320,640},{393,820},{693,1050},{800,600},{844,380},{1024,600},{1105,640},{1280,800}}) {
            int width = size[0], height = size[1];
            evaluate("probe.style.width='" + width + "px';probe.style.height='" + height + "px';true");
            await("probe.contentWindow.innerWidth===" + width + " && probe.contentWindow.innerHeight===" + height);
            check("navigation-and-canvas-" + width + "x" + height,
                "(() => { const doc=probe.contentDocument,win=probe.contentWindow;const within=(a,b)=>a.left>=b.left-1 && a.right<=b.right+1; const nav=doc.querySelector('nav').getBoundingClientRect(); const links=[...doc.querySelectorAll('nav a')]; const labelsFit=links.every(link=>{ const text=[...link.childNodes].find(node=>node.nodeType===3 && node.textContent.trim()); const range=doc.createRange();range.selectNodeContents(text);return within(range.getBoundingClientRect(),link.getBoundingClientRect()) && within(link.getBoundingClientRect(),nav); }); const canvas=doc.querySelector('#machine').getBoundingClientRect(), wrap=doc.querySelector('.machine-wrap').getBoundingClientRect(); return labelsFit && doc.documentElement.scrollWidth<=win.innerWidth && within(canvas,wrap) && canvas.height>100 && canvas.bottom<=wrap.bottom+2; })()");
            check("centered-draw-title-and-count-" + width,
                "(() => {const doc=probe.contentDocument,box=s=>doc.querySelector(s).getBoundingClientRect(),mid=r=>r.left+r.width/2;const title=box('.draw-card-top h1'),row=box('.draw-count-row'),header=box('.draw-card-top');return Math.abs(mid(title)-mid(header))<2 && Math.abs(mid(row)-mid(header))<2 && row.top>=box('#draw-button').bottom && box('.draw-method').top>=row.bottom;})()");
            if ((width == 693 && height == 1050) || (width == 1280 && height == 800)) {
                String tabletLayout = evaluate("JSON.stringify([...probe.contentDocument.querySelectorAll('.workspace,main,.draw-page,.draw-card,.draw-content,#machine,.number-slots .ball:first-child,#draw-button,footer,.sidebar')].map(el=>[el.className||el.id||el.tagName,Math.round(el.getBoundingClientRect().top),el.offsetWidth,el.offsetHeight]))");
                check("tablet-draw-fills-height-" + width + "x" + height + " " + tabletLayout,
                    "(() => { const doc=probe.contentDocument,win=probe.contentWindow;const box=s=>doc.querySelector(s).getBoundingClientRect();const edge=win.innerWidth<=900?box('.sidebar').top:win.innerHeight;const gap=edge-box('#draw-button').bottom;return gap>=0 && gap<115 && box('#draw-button').bottom<=edge && box('#machine').height>=320 && box('.number-slots .ball').width>=44; })()");
            }
        }
        evaluate("probe.remove();true");
    }

    private void check(String name, String expression) throws Exception {
        if (!"true".equals(evaluate(expression))) throw new AssertionError(name + " failed");
        passed.add(name);
    }

    private void await(String expression) throws Exception {
        long deadline = System.currentTimeMillis() + 30000;
        while (System.currentTimeMillis() < deadline) {
            if ("true".equals(evaluate(expression))) return;
            Thread.sleep(200);
        }
        throw new AssertionError("Timed out: " + expression);
    }

    private String evaluate(String script) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> value = new AtomicReference<>();
        runOnMainSync(() -> webView.evaluateJavascript(script, output -> { value.set(output); latch.countDown(); }));
        if (!latch.await(30, TimeUnit.SECONDS)) throw new AssertionError("WebView timed out evaluating " + script);
        return value.get();
    }

    private void reload() throws Exception {
        evaluate("window.documentBeforeReload=true;true");
        runOnMainSync(webView::reload);
        await("!window.documentBeforeReload && document.readyState==='complete' && document.querySelector('nav a.active')!==null");
    }

    private WebView findWebView(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = findWebView(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }
}
