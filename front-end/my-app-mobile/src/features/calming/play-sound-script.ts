/** Phát một tiếng ngắn; dùng chung cho WebView ẩn (native) và trang Expo web. */
export type PlayTone = (fromHz: number, toHz: number, seconds: number, volume: number) => void;
export type PlaySound = { host: React.ReactNode; on: boolean; toggle: () => void; play: PlayTone };

export const TONE_SCRIPT = `(function () {
  var audio = null;
  window.mylogTone = {
    start: function () { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); },
    stop: function () { if (audio) { audio.close(); audio = null; } },
    play: function (from, to, seconds, volume) {
      if (!audio) return;
      var now = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.setValueAtTime(from, now); osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
      gain.gain.setValueAtTime(0.0001, now); gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      osc.connect(gain); gain.connect(audio.destination); osc.start(); osc.stop(now + seconds + 0.02);
    },
  };
})();`;
