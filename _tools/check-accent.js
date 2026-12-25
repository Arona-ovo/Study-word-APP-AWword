// _tools/check-accent.js - 单词口音（英音 / 美音）校验（只读，不联网）
// 覆盖：
//  1) 有道地址：默认 / 老存档 / 脏值 → type=1；选了美音 → type=2；中文不带口音参数
//  2) 会用到有道词典音的三条路都跟着口音走：点词、单词自动朗读、整句降级后的逐词连读
//  3) 整句走系统语音时不受口音影响（和加这个功能之前一样）
//  4) setAccent：落盘、不冲掉别的语音设置、广播给压在下面的页面
//  5) 页面接线：三处入口都在；刷单词只在"给单词"的关出现（不提前报答案）
const fs = require('fs');
const path = require('path');
const { load, ROOT } = require('./lib/load');

let fail = 0;
const ok = (m) => console.log('  ✓ ' + m);
const bad = (m) => { fail++; console.error('  ✗ ' + m); };
const assert = (c, m) => (c ? ok(m) : bad(m));
const eq = (a, b, label) => {
  if (JSON.stringify(a) === JSON.stringify(b)) ok(label + ' = ' + JSON.stringify(b));
  else bad(label + ' 期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a));
};
const R = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/* ---------- 环境：内存 storage + 假播放器（记下每个地址，整句一律失败、单词一律成功） ---------- */
const mem = {};
const urls = [];
const events = [];
global.uni = {
  getStorageSync: (k) => mem[k],
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: (k) => { delete mem[k]; },
  showToast: () => {},
  $emit: (name, v) => { events.push([name, v]); },
  createInnerAudioContext: () => {
    const ctx = {
      src: '', _ok: null, _err: null,
      onEnded(cb) { ctx._ok = cb; },
      onError(cb) { ctx._err = cb; },
      play() {
        urls.push(ctx.src);
        const cb = /%20/.test(ctx.src) ? ctx._err : ctx._ok;
        setTimeout(() => cb && cb({}), 0);
      },
      stop() {}, destroy() {}
    };
    return ctx;
  }
};

const spoken = [];
let sysVoice = true;     // 系统语音可用吗
const webTts = {
  name: 'stub-web',
  isAvailable: () => sysVoice,
  isActivated: () => true,
  speak(text, lang, o) { spoken.push([text, lang]); setTimeout(o.onDone, 0); },
  stop() {}
};
const nativeTts = { name: 'stub-native', speak() {}, stop() {}, isAvailable: () => false };

// 老存档：有语音设置，但没有 accent 这个键
const KEY = 'fj_app_settings_v1';
mem[KEY] = { voice: { speed: 1.3, sfx: false } };
const settings = load('utils/settings.js');
settings.init();
const tts = load('utils/tts.js', { nativeTts, webTts, settings });
const config = load('services/config.js', { settings });
const voice = load('services/voice.js', {
  localTts: tts, settings,
  request: () => Promise.reject(new Error('不该联网')), ServiceError: Error, apiUsage: { record() {} },
  getAIConfig: config.getAIConfig, isAIEnabled: config.isAIEnabled, getVoicePrefs: config.getVoicePrefs,
  speechEndpoint: config.speechEndpoint, providerSupportsTTS: config.providerSupportsTTS
});

const types = () => urls.map(u => (/[?&]type=(\d)/.exec(u) || [])[1] || '-');
async function play(fn) {
  urls.length = 0; spoken.length = 0;
  fn();
  await wait(60);
  tts.stop();
}

(async () => {
  console.log('== 1. 有道地址里的口音 ==');
  eq(voice.getAccent(), 'uk', '老存档没有这一项 → 英音');
  await play(() => voice.speakWord('improve'));
  eq(urls, ['https://dict.youdao.com/dictvoice?type=1&audio=improve'], '英音地址');
  voice.setAccent('us');
  await play(() => voice.speakWord('improve'));
  eq(urls, ['https://dict.youdao.com/dictvoice?type=2&audio=improve'], '美音地址');
  await play(() => voice.speakWord('好', { lang: 'zh' }));
  assert(urls.length === 1 && /le=zh/.test(urls[0]) && !/type=/.test(urls[0]), '中文不带口音参数');
  settings.set({ voice: { accent: 'xx' } });
  await play(() => voice.speakWord('improve'));
  eq(types(), ['1'], '脏值回落英音');

  console.log('== 2. 其它走有道的路也跟着口音 ==');
  voice.setAccent('us');
  await play(() => voice.speakAuto('improve'));
  eq(types(), ['2'], '单词自动朗读');
  sysVoice = false;      // 没有系统语音 → 有道整句（失败）→ 逐词
  await play(() => voice.speakSentence('We protect it'));
  eq(types(), ['2', '2', '2', '2'], '整句降级：整句 1 次 + 逐词 3 次');
  sysVoice = true;

  console.log('== 3. 整句走系统语音，不受口音影响 ==');
  for (const a of ['uk', 'us']) {
    voice.setAccent(a);
    await play(() => voice.speakSentence('We protect it'));
    assert(urls.length === 0 && spoken.length === 1 && spoken[0][1] === 'en', a + '：系统语音念 1 次、没有网络请求');
  }

  console.log('== 4. setAccent 落盘 / 不误伤 / 广播 ==');
  events.length = 0;
  eq(voice.setAccent('us'), 'us', 'setAccent 返回');
  const saved = mem[KEY].voice;
  eq([saved.accent, saved.speed, saved.sfx], ['us', 1.3, false], '存档里口音已写入，语速 / 音效原样');
  eq(events, [['voice:accent', 'us']], '广播');

  console.log('== 5. 页面接线 ==');
  const comp = R('components/accent-switch/accent-switch.vue');
  assert(/\$t\('英音'\)/.test(comp) && /\$t\('美音'\)/.test(comp), '切换条有英音 / 美音两格');
  assert(/uni\.\$on\('voice:accent', this\.sync\)/.test(comp) && /uni\.\$off\('voice:accent', this\.sync\)/.test(comp),
    '订阅口音变化，销毁时退订');
  const drill = R('pkgStudy/pages/word-drill/word-drill.vue');
  assert(/v-if="promptIsWord"><accent-switch @change="sayWord" \/>/.test(drill),
    '刷单词：切完念当前词，且只在"给单词"的关出现');
  assert(/<accent-switch @change="speakWord" \/>/.test(R('pkgManage/pages/word-detail/word-detail.vue')), '单词详情有切换条');
  assert(/<accent-switch @change="previewAccent" \/>/.test(R('pkgManage/pages/settings/settings.vue')), '设置 › 语音有切换条');

  console.log(fail === 0 ? '\n单词口音全部通过 ✓' : '\n失败 ' + fail + ' 项 ✗');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
