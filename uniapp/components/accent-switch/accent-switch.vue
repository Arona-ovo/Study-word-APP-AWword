<template>
  <!-- 单词口音切换：点哪个就用哪个，之后全 App 的单词发音都按它来 -->
  <view class="acc">
    <view class="acc-item" :class="{ on: accent === 'uk' }" @tap="pick('uk')">{{ $t('英音') }}</view>
    <view class="acc-item" :class="{ on: accent === 'us' }" @tap="pick('us')">{{ $t('美音') }}</view>
  </view>
</template>

<script>
import { getAccent, setAccent } from '../../services/voice.js'

/**
 * 「英音 | 美音」切换条（刷单词的词卡 / 单词详情 / 设置 › 语音 共用）。
 *
 * 组件只管切换和记住，不管念哪个词：切完发 change，由页面自己念
 * （词卡念当前词，设置页念示例词）。
 * 点已经选中的那个也照发 —— 对用户来说就是"再听一次"，不能点了没反应。
 */
export default {
  name: 'AccentSwitch',
  emits: ['change'],
  data() {
    return { accent: getAccent() }
  },
  created() {
    // 在别的页面改了口音，这里的高亮要跟着变（页面压在栈里不会重新创建）
    try { uni.$on('voice:accent', this.sync) } catch (e) {}
  },
  beforeUnmount() {
    try { uni.$off('voice:accent', this.sync) } catch (e) {}
  },
  methods: {
    sync(v) {
      this.accent = v
    },
    pick(v) {
      this.accent = setAccent(v)
      this.$emit('change', this.accent)
    }
  }
}
</script>

<style scoped>
/* 与设置页的两段式切换（.seg）同一套视觉 */
.acc {
  display: inline-flex;
  flex-shrink: 0;
  padding: 4rpx;
  border-radius: 999rpx;
  background: rgba(23, 32, 26, 0.06);
  background: rgba(var(--neutral-rgb, 23, 32, 26), 0.06);
}

.acc-item {
  padding: 8rpx 28rpx;
  font-size: 24rpx;
  color: #5a6560;
  color: var(--ink-2, #5a6560);
  border-radius: 999rpx;
}

.acc-item:active { opacity: 0.7; }

.acc-item.on {
  color: #ffffff;
  background: #2e6bff;
  background: var(--brand, #2e6bff);
  font-weight: 500;
}
</style>
