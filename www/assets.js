/* ============================================================
 * assets.js — 资产库数据层（MYT-0012 v134）
 *
 * 管三类资产，存储位置按 REQUIREMENTS 5.1（R4 钉死，不许改）：
 *   场景组元数据 → localStorage 'moyutai-scenegroups-v1'
 *                  { schema:'moyutai.scenegroups.v1',
 *                    groups:[{id, name, items:[{name, ext}]}] }
 *                  id: 'sg'+时间戳36；图名 = 组内唯一字符串（去后缀）
 *   场景大文件   → IndexedDB 库 'moyutai-cg-scene'，store='scenes'，
 *                  key='<组id>::<场景名>'，value={dataUrl, ts}
 *   音频大文件   → IndexedDB 库 'moyutai-cg-audio'，store='audio'，
 *                  key='<组id>::<卡id>'，value={bytes(ArrayBuffer), mime, name, ext, ts}
 *                  卡数据侧只存 audioFile（文件名，含后缀），不存内容。
 *
 * 为什么独立库不借 cardgroups-full 的 cards store：
 *   R4 明确禁止复用 cards store（撞 key 空间；cards 存 dataUrl、
 *   音频是二进制 bytes，序列化格式也不同）。模式照抄 cardgroups-full.js
 *   （open/tx/prefix range 删组——TC-925 直读判据沿用同一写法）。
 *
 * API（window.ASSETS）：
 *   场景组：list() get(id) create(name) rename(id,name) remove(id) findByName(n)
 *   场景图：imgPut(gid,name,dataUrl) imgGet(gid,name) imgAll(gid)
 *           imgDel(gid,name) imgRename(gid,old,new) delGroupImages(gid)
 *   音频：  auPut(gid,cardId,bytes,mime,name) auGet(gid,cardId) auAll(gid)
 *           auDel(gid,cardId) delGroupAudio(gid)
 *   撞名（R8，TC-922/923）：importSceneZipPlan(zipBytes) → 决策报告，
 *                           applySceneZip(data, imgMap, opts) 执行合并/跳过/新建
 *   数据导出：sceneExportPlan(gid) → {json, images:[{name,ext,bytes}]}
 * ============================================================ */
'use strict';
(function (global) {
    /* v137 根因修复①：本文件在 IIFE 里，全局没有 dlog（av-common 的 dlog 封在它自己的 IIFE 里，
     * 只挂在 window.__avCommon.dlog；cardgroups-ui 是自己又定义了一份）。v135 加日志时直接写了裸 dlog
     * → 真机 ReferenceError: dlog is not defined，把「音频导出」和「场景图导入」两条链一起打挂
     * （老板 12-17 20:04 日志实锤）。日志函数绝不能抛、也绝不能依赖别处恰好有全局同名函数。 */
    function dlog(msg) {
        try {
            var cm = global.__avCommon;
            if (cm && cm.dlog) { cm.dlog(msg); return; }
            var cap = global.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (p && p.append) {
                var r = p.append({ text: '[as] ' + msg });
                if (r && r.catch) r.catch(function () { });
            } else if (global.console && global.console.log) {
                global.console.log('[as] ' + msg);
            }
        } catch (e) { }
    }

    var SG_SCHEMA = 'moyutai.scenegroups.v1';
    var SG_KEY = 'moyutai-scenegroups-v1';
    var RENAME_KEY = 'moyutai-scenegroup-renames-v1';   /* v147：场景图改名台账 { gid: { 旧名: 新名 } } */
    var SCENE_DB = 'moyutai-cg-scene', SCENE_STORE = 'scenes';
    var AUDIO_DB = 'moyutai-cg-audio', AUDIO_STORE = 'audio';

    function _raw() {
        try {
            var o = JSON.parse(localStorage.getItem(SG_KEY) || 'null');
            if (o && o.schema === SG_SCHEMA && Array.isArray(o.groups)) return o;
        } catch (e) { /* fallthrough */ }
        return { schema: SG_SCHEMA, groups: [] };
    }
    function _write(o) { localStorage.setItem(SG_KEY, JSON.stringify(o)); }

    /* v147：只在图字节成功搬迁后写改名台账；旧名已恢复为有效图时不自动映射。 */
    function readRenames() {
        try {
            var o = JSON.parse(localStorage.getItem(RENAME_KEY) || '{}');
            return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
        } catch (e) { return {}; }
    }
    function writeRenames(o) { localStorage.setItem(RENAME_KEY, JSON.stringify(o)); }
    function recordRename(gid, oldName, newName) {
        var all = readRenames(), led = all[gid] || {};
        /* 连续改名 A→B→C：A 与 B 的旧引用最终都应指向 C。 */
        Object.keys(led).forEach(function (n) { if (led[n] === oldName) led[n] = newName; });
        led[oldName] = newName;
        delete led[newName];
        all[gid] = led;
        writeRenames(all);
    }

    /* ---------- IndexedDB 通用（两个库同构，抽一份） ---------- */
    var _dbs = {};
    function openDb(name, store, v) {
        if (_dbs[name]) return Promise.resolve(_dbs[name]);
        return new Promise(function (res, rej) {
            var rq = indexedDB.open(name, v || 1);
            rq.onupgradeneeded = function () { rq.result.createObjectStore(store); };
            rq.onsuccess = function () { _dbs[name] = rq.result; res(_dbs[name]); };
            rq.onerror = function () { rej(rq.error); };
        });
    }
    function tx(dbName, store, mode, fn) {
        return openDb(dbName, store).then(function (db) {
            return new Promise(function (res, rej) {
                var t = db.transaction(store, mode);
                var os = t.objectStore(store);
                var out;
                try { out = fn(os); } catch (e) { rej(e); return; }
                t.oncomplete = function () { res(out && out._r !== undefined ? out._r : out); };
                t.onerror = function () { rej(t.error); };
                t.onabort = function () { rej(t.error || new Error('idb abort')); };
            });
        });
    }

    function dataUrlToU8(du) {
        var b64 = String(du).split(',')[1] || '';
        var bin = atob(b64); var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }
    function u8ToDataUrl(u8, mime) {
        var s = '', CH = 8192;
        for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
        return 'data:' + (mime || 'application/octet-stream') + ';base64,' + btoa(s);
    }

    /* dataUrl → {ext, mime}（存图名后缀用） */
    function dataUrlExt(du) {
        var m = /^data:image\/([a-z0-9+.-]+);/i.exec(String(du).slice(0, 60));
        if (!m) return 'png';
        var t = m[1].toLowerCase();
        if (t === 'jpeg') return 'jpg';
        if (t === 'svg+xml') return 'svg';
        return t;
    }

    var ASSETS = {
        SCHEMA: SG_SCHEMA,

        /* ================= 场景组（元数据） ================= */
        list: function () { return _raw().groups.slice(); },
        get: function (id) {
            var g = _raw().groups.filter(function (x) { return x.id === id; })[0];
            return g || null;
        },
        nameOf: function (id) {
            var g = this.get(id); return g ? g.name : null;
        },
        findByName: function (name) {
            return _raw().groups.filter(function (x) { return x.name === name; })[0] || null;
        },
        create: function (name) {
            name = String(name || '').trim();
            if (!name) return { ok: false, reason: '组名不能为空' };
            var o = _raw();
            if (o.groups.some(function (x) { return x.name === name; }))
                return { ok: false, reason: '同名组已存在' };
            var g = { id: 'sg' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: name, items: [] };
            o.groups.push(g); _write(o);
            return { ok: true, id: g.id };
        },
        rename: function (id, name) {
            name = String(name || '').trim();
            var o = _raw();
            if (o.groups.some(function (x) { return x.id !== id && x.name === name; })) return { ok: false, reason: '同名组已存在' };
            var g = o.groups.filter(function (x) { return x.id === id; })[0];
            if (!g) return { ok: false, reason: '组不存在' };
            g.name = name; _write(o);
            return { ok: true };
        },
        /* 删组：元数据 + 两库该组前缀 key 全清（R4 删除清理，TC-925 直读判据） */
        remove: function (id) {
            var o = _raw();
            var before = o.groups.length;
            o.groups = o.groups.filter(function (x) { return x.id !== id; });
            if (o.groups.length === before) return Promise.resolve(false);
            _write(o);
            this.clearRenames(id);
            return Promise.all([
                this.delGroupImages(id),
                this.delGroupAudioAll(id)
            ]).then(function () { return true; });
        },

        /* ================= 场景图（大文件） ================= */
        /* 图名规则：组内唯一、去后缀；写元数据 + 图字节双写，失败回滚元数据 */
        imgAdd: function (gid, name, dataUrl) {
            var self = this;
            dlog('[assets] imgAdd gid=' + gid + ' name=' + name + ' bytes=' + (dataUrl || '').length);
            name = String(name || '').trim();
            var ext = dataUrlExt(dataUrl);
            /* v137 根因修复②（v134 起就有）：以前 this.get(gid) 拿到的是 _raw() 新解析出来的游离对象，
             * push 完再 _write(_raw()) 写回的是又一份没改过的解析结果 → 场景图元数据从来没落过盘。
             * 表现 = 导入提示「成功」、图却不显示（字节写进了 IndexedDB，items 列表却是空的）。
             * 读、改、写必须是同一份对象。imgDel / imgRename / delGroupImages 同病同修。 */
            var o = _raw();
            var g = o.groups.filter(function (x) { return x.id === gid; })[0];
            if (!g) return Promise.resolve({ ok: false, reason: '组不存在' });
            if (!name) return Promise.resolve({ ok: false, reason: '图名不能为空' });
            if (g.items.some(function (x) { return x.name === name; }))
                return Promise.resolve({ ok: false, reason: '组内同名图已存在' });
            g.items.push({ name: name, ext: ext });
            _write(o);
            return tx(SCENE_DB, SCENE_STORE, 'readwrite', function (os) {
                os.put({ dataUrl: dataUrl, ts: Date.now() }, gid + '::' + name);
            }).then(function () {
                dlog('[assets] imgAdd OK name=' + name + ' ext=' + ext);
                return { ok: true, name: name, ext: ext };
            }, function (e) {
                dlog('[assets] imgAdd IDB-ERR name=' + name + ' : ' + ((e && e.message) || e));
                /* IDB 失败 → 回滚元数据条目 */
                var o2 = _raw();
                var g2 = o2.groups.filter(function (x) { return x.id === gid; })[0];
                if (g2) { g2.items = g2.items.filter(function (x) { return x.name !== name; }); _write(o2); }
                return { ok: false, reason: (e && e.message) || '写入失败' };
            });
        },
        imgGet: function (gid, name) {
            return tx(SCENE_DB, SCENE_STORE, 'readonly', function (os) {
                var rq = os.get(gid + '::' + name);
                var holder = { _r: null };
                rq.onsuccess = function () { holder._r = rq.result ? rq.result.dataUrl : null; };
                return holder;
            });
        },
        /* 组内全部图 → { name: dataUrl }（导出/预览用） */
        imgAll: function (gid) {
            return tx(SCENE_DB, SCENE_STORE, 'readonly', function (os) {
                var range = IDBKeyRange.bound(gid + '::', gid + '::\uffff');
                var out = {};
                var cursor = { _r: null };
                var rq = os.openCursor(range);
                rq.onsuccess = function () {
                    var c = rq.result;
                    if (!c) { cursor._r = out; return; }
                    var name = String(c.key).split('::').slice(1).join('::');
                    out[name] = c.value && c.value.dataUrl;
                    c.continue();
                };
                return cursor;
            });
        },
        imgDel: function (gid, name) {
            /* 元数据 + 字节同步删（R4 删除清理）。v137：读改写同一份对象（见 imgAdd 注释） */
            var o = _raw();
            var g = o.groups.filter(function (x) { return x.id === gid; })[0];
            if (g) {
                g.items = g.items.filter(function (x) { return x.name !== name; });
                _write(o);
            }
            return tx(SCENE_DB, SCENE_STORE, 'readwrite', function (os) {
                os.delete(gid + '::' + name);
            });
        },
        /* ================= 场景图改名台账（v147 F-07 改名同步引用） ================= */
        /* 老板 12-18 18:47 选 A：改名记旧名→新名，工程打开时检测到失效引用就提示批量更新。
         * 台账按组 id 存 localStorage，与场景组元数据同一套（同机、同浏览器）。 */
        pendingRenames: function (gid, names) {
            var led = readRenames()[gid] || {};
            var g = this.get(gid);
            var have = {};
            ((g && g.items) || []).forEach(function (it) { have[it.name] = true; });
            var out = [], seen = {};
            (names || []).forEach(function (n) {
                if (!n || typeof n !== 'string' || have[n] || seen[n]) return;
                var to = led[n];
                if (to && have[to]) { seen[n] = true; out.push({ from: n, to: to }); }
            });
            return out;
        },
        consumeRenames: function (gid, fromNames) {
            var all = readRenames();
            var led = all[gid];
            if (!led) return;
            (fromNames || []).forEach(function (n) { delete led[n]; });
            if (!Object.keys(led).length) delete all[gid];
            writeRenames(all);
        },
        clearRenames: function (gid) {
            var all = readRenames();
            delete all[gid];
            writeRenames(all);
        },
        /* 组内改名：元数据 + key 同步搬；同时记台账供工程侧批量更新（v147） */
        imgRename: function (gid, oldName, newName) {
            var self = this;
            newName = String(newName || '').trim();
            var o = _raw();
            var g = o.groups.filter(function (x) { return x.id === gid; })[0];
            if (!g) return Promise.resolve({ ok: false, reason: '组不存在' });
            if (!newName) return Promise.resolve({ ok: false, reason: '新名不能为空' });
            if (newName === oldName) return Promise.resolve({ ok: true });
            if (g.items.some(function (x) { return x.name === newName; }))
                return Promise.resolve({ ok: false, reason: '组内同名图已存在' });
            var it = g.items.filter(function (x) { return x.name === oldName; })[0];
            if (!it) return Promise.resolve({ ok: false, reason: '原图不存在' });
            return this.imgGet(gid, oldName).then(function (du) {
                if (!du) return { ok: false, reason: '图字节缺失（孤儿条目）' };
                /* v137：imgGet 是异步的，回来时重新读一份再改，避免拿过期快照覆盖别人的写入 */
                var o2 = _raw();
                var g2 = o2.groups.filter(function (x) { return x.id === gid; })[0];
                var it2 = g2 ? g2.items.filter(function (x) { return x.name === oldName; })[0] : null;
                if (!it2) return { ok: false, reason: '原图不存在' };
                it2.name = newName; _write(o2);
                return tx(SCENE_DB, SCENE_STORE, 'readwrite', function (os) {
                    os.put({ dataUrl: du, ts: Date.now() }, gid + '::' + newName);
                    os.delete(gid + '::' + oldName);
                }).then(function () {
                    recordRename(gid, oldName, newName);
                    return { ok: true, name: newName };
                });
            });
        },
        delGroupImages: function (gid) {
            var o = _raw();
            var g = o.groups.filter(function (x) { return x.id === gid; })[0];
            if (g) { g.items = []; _write(o); }
            return tx(SCENE_DB, SCENE_STORE, 'readwrite', function (os) {
                var range = IDBKeyRange.bound(gid + '::', gid + '::\uffff');
                os.delete(range);
            });
        },

        /* ================= 音频（大文件） ================= */
        auPut: function (gid, cardId, bytes, mime, name) {
            dlog('[assets] auPut gid=' + gid + ' cardId=' + cardId + ' name=' + name + ' bytes=' + (bytes ? bytes.byteLength || bytes.length : 0) + ' mime=' + mime);
            var ext = /\.([a-z0-9]+)$/i.exec(String(name || ''));
            return tx(AUDIO_DB, AUDIO_STORE, 'readwrite', function (os) {
                os.put({ bytes: bytes, mime: mime || 'audio/mpeg', name: name, ext: ext ? ext[1].toLowerCase() : '', ts: Date.now() }, gid + '::' + cardId);
            });
        },
        auGet: function (gid, cardId) {
            return tx(AUDIO_DB, AUDIO_STORE, 'readonly', function (os) {
                var rq = os.get(gid + '::' + cardId);
                var holder = { _r: null };
                rq.onsuccess = function () { holder._r = rq.result; };
                return holder;
            });
        },
        auAll: function (gid) {
            return tx(AUDIO_DB, AUDIO_STORE, 'readonly', function (os) {
                dlog('[assets] auAll read gid=' + gid);
                var range = IDBKeyRange.bound(gid + '::', gid + '::\uffff');
                var out = {};
                var cursor = { _r: null };
                var rq = os.openCursor(range);
                rq.onsuccess = function () {
                    var c = rq.result;
                    if (!c) { cursor._r = out; return; }
                    var cardId = String(c.key).split('::')[1];
                    out[cardId] = c.value;
                    c.continue();
                };
                return cursor;
            }).then(function (res) {
                dlog('[assets] auAll result gid=' + gid + ' count=' + Object.keys(res || {}).length);
                return res;
            });
        },
        auDel: function (gid, cardId) {
            return tx(AUDIO_DB, AUDIO_STORE, 'readwrite', function (os) {
                os.delete(gid + '::' + cardId);
            });
        },
        delGroupAudioAll: function (gid) {
            return tx(AUDIO_DB, AUDIO_STORE, 'readwrite', function (os) {
                var range = IDBKeyRange.bound(gid + '::', gid + '::\uffff');
                os.delete(range);
            });
        },

        /* ================= 导出计划（zip 组装素材） ================= */
        /* sceneExportPlan(gid) → Promise<{ok, name, json, images:[{name, ext, u8}]}> */
        sceneExportPlan: function (gid) {
            var g = this.get(gid);
            if (!g) return Promise.resolve({ ok: false, reason: '组不存在' });
            var json = { schema: SG_SCHEMA, name: g.name, exportedAt: new Date().toISOString(), scenes: [] };
            return this.imgAll(gid).then(function (map) {
                var images = [];
                var orphan = 0;
                (g.items || []).forEach(function (it) {
                    var du = map[it.name];
                    if (!du) { orphan++; return; }
                    json.scenes.push({ name: it.name, file: 'scenes/' + it.name + '.' + it.ext });
                    images.push({ name: it.name, ext: it.ext, u8: dataUrlToU8(du) });
                });
                return { ok: true, id: gid, name: g.name, json: json, images: images, orphan: orphan };
            });
        },

        /* ================= 导入（R8 撞名策略） ================= */
        /* 撞名决策（纯函数，UI 层先给用户看报告再 apply）：
         *   data = {schema, name, scenes:[{name, file}]}；imgMap = {'scenes/<名>.<ext>': u8, '<名>': u8}
         *   opts.existing = 同名组对象（可 null）
         * 返回 {targetGid, targetName, add:[{name,ext,u8}], skip:[{name,reason}], newGroup:boolean}
         *   - 同名组：按图名合并；组内同名图跳过（报数）；同名但字节不同 → 跳过且 reason 带内容差异（警告条目，TC-922 不静默丢版本）
         *   - 无同名组：新建组认回（TC-923） */
        importSceneZipPlan: function (data, imgMap, existing) {
            var self = this;
            if (!data || data.schema !== SG_SCHEMA || !Array.isArray(data.scenes))
                return { ok: false, reason: '不是场景组包（schema 不符）' };
            var add = [], skip = [];
            var g = existing || null;
            var curItems = g ? (g.items || []) : [];
            data.scenes.forEach(function (sc) {
                var nm = String(sc.name || '').trim();
                if (!nm) { skip.push({ name: '(空名)', reason: '图名为空' }); return; }
                var ext = (/\.([a-z0-9]+)$/i.exec(sc.file || '') || [])[1] || 'png';
                var u8 = imgMap['scenes/' + nm + '.' + ext] || imgMap[nm + '.' + ext] ||
                         imgMap['scenes/' + nm] || imgMap[nm];
                if (!u8) { skip.push({ name: nm, reason: 'zip 内缺图字节' }); return; }
                var hit = curItems.filter(function (x) { return x.name === nm; })[0];
                if (hit) {
                    /* 同名跳过；内容是否一致要在 apply 时与库内字节比对（这里先按名跳过，reason 标注待比） */
                    skip.push({ name: nm, reason: '组内同名图跳过', pendingHashCheck: true, u8: u8, ext: ext });
                    return;
                }
                add.push({ name: nm, ext: ext, u8: u8 });
            });
            return {
                ok: true,
                targetName: g ? g.name : String(data.name || '').trim(),
                newGroup: !g,
                add: add,
                skip: skip
            };
        },
        /* 执行导入计划（TC-922 数守恒：skip.length + add.length === zip scenes 数，UI 层核对） */
        applySceneZipPlan: function (plan) {
            var self = this;
            if (!plan || !plan.ok) return Promise.resolve({ ok: false, reason: (plan && plan.reason) || '计划无效' });
            var gid;
            var p;
            if (plan.newGroup) {
                var r = this.create(plan.targetName);
                if (!r.ok) return Promise.resolve(r);
                gid = r.id;
            } else {
                var g = this.findByName(plan.targetName) || this.get(plan.targetGid || '');
                if (!g) return Promise.resolve({ ok: false, reason: '目标组消失' });
                gid = g.id;
            }
            /* 同名条目哈希比对：读库内字节，一致 → 静默跳过确认；不一致 → 警告（TC-922） */
            var jobs = plan.add.map(function (a) {
                return self.imgAdd(gid, a.name, u8ToDataUrl(a.u8, 'image/' + (a.ext === 'jpg' ? 'jpeg' : a.ext)));
            });
            var warnings = [];
            var pend = plan.skip.filter(function (s) { return s.pendingHashCheck; });
            if (pend.length) {
                jobs = jobs.concat(pend.map(function (s) {
                    return self.imgGet(gid, s.name).then(function (du) {
                        if (!du) { warnings.push(s.name + '：库内字节缺失但按名跳过'); return; }
                        var cur = dataUrlToU8(du);
                        if (cur.length !== s.u8.length) { warnings.push(s.name + '：同名但内容不同（按跳过处理，未覆盖）'); return; }
                        for (var i = 0; i < cur.length; i++) {
                            if (cur[i] !== s.u8[i]) { warnings.push(s.name + '：同名但内容不同（按跳过处理，未覆盖）'); return; }
                        }
                        /* 字节一致：真重名，正常跳过 */
                    });
                }));
            }
            return Promise.all(jobs).then(function (rs) {
                var fail = rs.filter(function (r) { return r && r.ok === false; });
                dlog('[assets] applySceneZipPlan gid=' + gid + ' add=' + plan.add.length + ' skip=' + plan.skip.length + ' fail=' + fail.length + ' warn=' + warnings.length + (fail.length ? ' ERR0=' + JSON.stringify(fail[0]) : ''));
                return { ok: fail.length === 0, gid: gid, warnings: warnings,
                         added: rs.filter(function (r) { return r && r.ok; }).length,
                         skipped: plan.skip.length, failed: fail.length };
            });
        },

        /* ================= 音频导入认回（F-05，按角色名对号入座） ================= */
        /* v147：只认 chars_full/<角色名>.<mp3|wav>（老板 12-18 18:47：audio/ 目录废弃，不再兼容） */
        matchAudioByName: function (gid, audioName) {
            var g = this.get(gid);
            if (!g) return null;
            var nm = String(audioName || '').replace(/\.[^.]+$/, '');
            var cg = window.CCG ? window.CCG.get(gid) : null;
            if (!cg || !Array.isArray(cg.cards)) return null;
            return cg.cards.filter(function (c) { return c.name === nm; })[0] || null;
        },
        auImportEntry: function (gid, audioName, u8, mime) {
            var card = this.matchAudioByName(gid, audioName);
            if (!card) return { ok: false, reason: '组内无同名角色：' + audioName };
            var self = this;
            return this.auPut(gid, card.id, u8.buffer || u8, mime, audioName).then(function () {
                /* 卡数据侧记文件名（F-02：只存文件名与后缀） */
                try {
                    var cg = window.CCG.get(gid);
                    var c = cg.cards.filter(function (x) { return x.id === card.id; })[0];
                    if (c) { c.audioFile = audioName; window.CCG.saveData(gid, cg); }
                } catch (e) { /* 卡侧记录失败不阻塞音频字节 */ }
                return { ok: true, cardId: card.id, name: audioName };
            });
        }
    };

    global.ASSETS = ASSETS;
})(window);
