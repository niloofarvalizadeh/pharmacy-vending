/**
 * Pharmacy Vending Kiosk - Audio Manager
 * Zero-overhead Web Audio API Sound Synthesizer & Speech Synthesis Guide
 */

'use strict';

class KioskAudioManager {
  constructor() {
    this.audioCtx = null;
    this.isMuted = false;
    this.speechSynthesis = window.speechSynthesis || null;
    this.selectedVoice = null;

    // Check saved preference
    const savedMute = localStorage.getItem('kiosk_audio_muted');
    if (savedMute !== null) {
      this.isMuted = savedMute === 'true';
    }

    this._initSpeech();
  }

  _getAudioContext() {
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  _initSpeech() {
    if (!this.speechSynthesis) return;

    const findVoice = () => {
      const voices = this.speechSynthesis.getVoices();
      // Look for Persian (fa-IR, fa) or fallback to Arabic / default smooth voice
      this.selectedVoice = voices.find(v => v.lang.startsWith('fa')) ||
        voices.find(v => v.lang.startsWith('ar')) ||
        voices[0] || null;
    };

    findVoice();
    if (this.speechSynthesis.onvoiceschanged !== undefined) {
      this.speechSynthesis.onvoiceschanged = findVoice;
    }
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    localStorage.setItem('kiosk_audio_muted', this.isMuted ? 'true' : 'false');
    if (this.isMuted && this.speechSynthesis) {
      this.speechSynthesis.cancel();
    } else if (!this.isMuted) {
      this.playTap();
      this.speak('راهنمای صوتی فعال شد');
    }
    return this.isMuted;
  }

  // --- Web Audio Synthesizer Sounds ---

  playTap() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.05);

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch { }
  }

  // Soft marimba-like "tok" (~0.25s): warm single note with a quiet overtone
  // playBuy() {
  //   if (this.isMuted) return;
  //   try {
  //     const ctx = this._getAudioContext();
  //     if (!ctx) return;
  //     const now = ctx.currentTime;

  //     // [frequency, peak gain, decay seconds]
  //     [[784.0, 0.10, 0.25],   // G5 fundamental
  //      [3136.0, 0.02, 0.07]   // 4th harmonic: short woody attack
  //     ].forEach(([freq, peak, decay]) => {
  //       const osc = ctx.createOscillator();
  //       const gain = ctx.createGain();

  //       osc.type = 'sine';
  //       osc.frequency.setValueAtTime(freq, now);

  //       gain.gain.setValueAtTime(0.0001, now);
  //       gain.gain.exponentialRampToValueAtTime(peak, now + 0.006);
  //       gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

  //       osc.connect(gain);
  //       gain.connect(ctx.destination);

  //       osc.start(now);
  //       osc.stop(now + decay + 0.02);
  //     });
  //   } catch {}
  // }
  playBuy() {
    if (this.isMuted) return;

    const ctx = this._getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // [frequency, volume, duration, delay]
    [
      [659.25, 0.07, 0.75, 0],    // E5
      [880.00, 0.045, 0.85, 0.12], // A5
      [1046.50, 0.025, 0.65, 0.24] // C6
    ].forEach(([freq, volume, duration, delay]) => {
      const start = now + delay;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + duration + 0.02);
    });
  }

  // Option 2: soft bubble pop (~0.15s). Use window.kioskAudio.playBuyPop()
  playBuyPop() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Body: quick rising pop
      const pop = ctx.createOscillator();
      const popGain = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(350, now);
      pop.frequency.exponentialRampToValueAtTime(620, now + 0.08);
      popGain.gain.setValueAtTime(0.0001, now);
      popGain.gain.exponentialRampToValueAtTime(0.09, now + 0.01);
      popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      pop.connect(popGain);
      popGain.connect(ctx.destination);
      pop.start(now);
      pop.stop(now + 0.17);

      // Sparkle: very quiet high note
      const sp = ctx.createOscillator();
      const spGain = ctx.createGain();
      sp.type = 'sine';
      sp.frequency.setValueAtTime(1318.5, now + 0.05);
      spGain.gain.setValueAtTime(0.0001, now + 0.05);
      spGain.gain.exponentialRampToValueAtTime(0.025, now + 0.065);
      spGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      sp.connect(spGain);
      spGain.connect(ctx.destination);
      sp.start(now + 0.05);
      sp.stop(now + 0.22);
    } catch { }
  }

  // Previous option: two gentle rising sine notes (~0.25s). Use window.kioskAudio.playBuyChime()
  playBuyChime() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      [659.25, 880.0].forEach((freq, idx) => { // E5 -> A5
        const start = now + idx * 0.07;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        // Soft attack (no click) then smooth decay
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.07, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.2);
      });
    } catch { }
  }

  playSuccess() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // High harmonic two-tone clinical chord
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.2, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.35);
      });
    } catch { }
  }

  playAlert() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      [350, 300].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.15);

        gain.gain.setValueAtTime(0.12, now + idx * 0.15);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.15 + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.15);
        osc.stop(now + idx * 0.15 + 0.2);
      });
    } catch { }
  }

  playDispenseSound() {
    if (this.isMuted) return;
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Soft mechanical hum followed by a crisp drop chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.linearRampToValueAtTime(160, now + 1.2);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 1.2);
    } catch { }
  }

  // --- Persian Voice Guidance ---

  speak(text) {
    if (this.isMuted || !this.speechSynthesis) return;

    try {
      this.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
      }
      utterance.lang = 'fa-IR';
      utterance.rate = 0.95;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      this.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('Speech synthesis error:', err);
    }
  }

  // Flow-specific voice prompts
  speakWelcome() {
    this.speak('به کیوسک هوشمند داروخانه خوش آمدید. لطفاً داروی مورد نظر خود را انتخاب نمایید.');
  }

  speakProductSelected(productName) {
    this.speak(`${productName} انتخاب شد. جهت پرداخت لطفاً تایید کنید.`);
  }

  speakPaymentPrompt(amountToman) {
    this.speak(`مبلغ ${amountToman.toLocaleString('fa-IR')} تومان. لطفاً کارت بانکی خود را در کارتخوان سمت راست بکشید.`);
  }

  speakDispensing() {
    this.speak('پرداخت با موفقیت انجام شد. داروی شما در حال تحویل در دریچه پایینی است.');
  }

  speakDispensedSuccess() {
    this.speak('داروی شما در دریچه پایین قرار گرفت. با تشکر از خرید شما، شاد و سلامت باشید.');
  }

  speakRefundPending() {
    this.speak('متاسفانه کالا در دریچه تحویل نشد. مبلغ کسر شده به صورت خودکار به حساب بانکی شما مسترد می‌گردد.');
  }
}

// Global instance
window.kioskAudio = new KioskAudioManager();
