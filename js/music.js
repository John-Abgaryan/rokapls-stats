// The Wrapped song. It comes from the gallery server, behind the password.
let loading = null;
let address = null; // a blob: address, once downloaded

/** Downloads the song ahead of time, so it can start the moment Wrapped is opened. */
export function loadMusic(ctx) {
  loading ??= ctx.gallery.music()
    .then((blob) => {
      address = URL.createObjectURL(blob);
    })
    .catch(() => {
      loading = null; // try again next time
    });
  return loading;
}

/**
 * The song for one showing of Wrapped, from the start. iPhones only let sound begin from a tap,
 * so call `play` from tap handlers: if the download was late, the next tap starts it.
 */
export function createSong(ctx) {
  const audio = new Audio();
  audio.loop = true;
  let stopped = false;
  const play = () => {
    if (stopped || !address) return;
    if (!audio.src) audio.src = address;
    if (audio.paused) audio.play().catch(() => {});
  };
  play();
  if (!address) loadMusic(ctx).then(play);
  return {
    play,
    pause: () => audio.pause(),
    restart() {
      audio.currentTime = 0;
      play();
    },
    /** Returns whether it is now muted. */
    toggleMute: () => (audio.muted = !audio.muted),
    stop() {
      stopped = true;
      audio.pause();
      audio.removeAttribute('src');
    },
  };
}
