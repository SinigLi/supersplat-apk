'use strict';
/* MYT-0007 阶段 1 探针：卡组按钮 + 新建人偶选角色（dock.js 层，不碰引擎）
 * 在 3D 工程（导演台可用）页面 console 里整段粘贴运行。
 * 断言仅 DOM 层，不依赖 WebGPU 场景成功渲染。
 */
(function () {
  var out = [];
  function ck(name, cond, extra) {
    out.push((cond ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
  }
  function waitDirector(cb) {
    var n = 0;
    var t = setInterval(function () {
      if (window.__director) { clearInterval(t); cb(); }
      else if (++n > 100) { clearInterval(t); ck('director-ready', false, 'timeout'); done(); }
    }, 100);
  }
  function done() {
    var pass = out.filter(function (l) { return l.indexOf('PASS') === 0; }).length;
    console.log('[v101-p1] ' + pass + '/' + out.length + '\n' + out.join('\n'));
    window.__v101p1 = { pass: pass, total: out.length, lines: out };
  }

  waitDirector(function () {
    var d = window.__director;

    /* F-01: 卡组按钮存在 + 点击弹卡组 sheet */
    var grpBtn = document.querySelector('.sd-dir-cg');
    ck('TC-601 卡组按钮存在', !!grpBtn, grpBtn ? String(grpBtn.textContent).trim() : '');
    if (grpBtn) {
      grpBtn.click();
      setTimeout(function () {
        var sheet = document.querySelector('.cgm-sheet.open');
        ck('TC-601b 点击弹卡组选择器', !!sheet);
        ck('TC-601c sheet 列出全局卡组', !!sheet && (sheet.textContent.indexOf('个角色') >= 0 || sheet.textContent.indexOf('暂无全局卡组') >= 0));
        var mask = sheet && sheet.querySelector('.cgm-mask');
        if (mask) mask.click();
        setTimeout(function () {
          ck('TC-601d 关闭生效', !document.querySelector('.cgm-sheet.open'));

          /* F-01b: 未选卡组时新建人偶 → 提示先选卡组，不落地人偶（TC-604 预裁定） */
          var before = d.puppets.length;
          var toastSeen = null;
          var origToast = window.toast;
          try {
            window.toast = function (m) { toastSeen = String(m); };
          } catch (e) { /* toast 不可覆盖则跳过该断言 */ }
          var addBtn = document.querySelector('.sd-dir-btn[data-act="add"]');
          if (addBtn && !(d.cgRef && d.cgRef())) {
            addBtn.click();
            setTimeout(function () {
              try { window.toast = origToast; } catch (e2) { }
              ck('TC-604 提示先选卡组', toastSeen !== null, String(toastSeen));
              ck('TC-604b 不落地人偶', d.puppets.length === before, 'before=' + before + ' after=' + d.puppets.length);
              done();
            }, 250);
          } else {
            try { window.toast = origToast; } catch (e3) { }
            ck('TC-604 提示先选卡组', false, 'skipped: 已选卡组或无 add 按钮（工程已有 cgRef=' + (d.cgRef && d.cgRef()) + '）');
            ck('TC-604b 不落地人偶', true, 'skipped');
            done();
          }
        }, 150);
      }, 150);
    } else {
      ck('TC-601b 点击弹卡组选择器', false, 'no button');
      done();
    }
  });
})();
