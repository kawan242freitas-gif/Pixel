// Connect the supplied interactive profile UI to the current POLCORD account.
(() => {
  if (window.parent === window) return;
  let accountId = null;
  let savedProfile = null;
  let savedAppearance = '';
  let accountProfile = null;
  let savedThought = '';
  let activityProfile = null;
  const gifFrames = new Map();
  const originalCommit = commit;

  function firstGifFrame(url) {
    if (!gifFrames.has(url)) gifFrames.set(url, (async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('GIF indisponível');
        const bitmap = await createImageBitmap(await response.blob());
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return canvas.toDataURL('image/png');
      } catch (_) { return null; }
    })());
    return gifFrames.get(url);
  }

  function showAvatar(target, url, staticGif = false) {
    target.dataset.mediaUrl = url || '';
    target.replaceChildren();
    if (!url) { target.innerHTML = ico('user'); return; }
    const setImage = source => {
      if (target.dataset.mediaUrl !== url) return;
      target.replaceChildren();
      if (!source) { target.innerHTML = ico('user'); return; }
      const image = document.createElement('img');
      image.src = source;
      image.alt = '';
      image.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:50%';
      target.append(image);
    };
    if (staticGif && /\.gif(?:[?#]|$)/i.test(url)) {
      target.innerHTML = ico('user');
      firstGifFrame(url).then(setImage);
    } else setImage(url);
  }

  function showBannerThumbnail(url) {
    const target = document.querySelector('#bannerUploadPreview');
    target.dataset.mediaUrl = url || '';
    target.style.backgroundImage = '';
    if (!url) return;
    if (/\.gif(?:[?#]|$)/i.test(url)) {
      firstGifFrame(url).then(frame => {
        if (target.dataset.mediaUrl === url && frame) target.style.backgroundImage = `url("${frame}")`;
      });
    } else target.style.backgroundImage = `url("${url}")`;
  }

  function currentProfile() {
    return { name: state.name.trim(), username: state.username.trim(), status: state.status };
  }

  function currentAppearance() {
    return {
      pronouns: state.pronouns || '', region: state.region || '', bio: state.bio || '',
      style: state.style || 'bold', theme: state.theme || '#050506', banner: state.banner || '#292b33',
      thought: state.thought || '', activity: Array.isArray(state.activity) ? state.activity : [],
      music: state.music || null,
    };
  }

  function activityElapsed(startedAt) {
    const start = new Date(startedAt).getTime();
    const total = Number.isFinite(start) ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0;
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');
  }

  function renderActivity() {
    const profile = activityProfile || {};
    const section = document.querySelector('#editorActivityPreview');
    const updated = new Date(profile.activity_updated_at).getTime();
    const recent = Number.isFinite(updated) && Date.now() - updated < 120000;
    const logo = document.querySelector('#editorGameLogo');
    if (profile.activityIcon !== logo.getAttribute('src')) {
      logo.hidden = true;
      logo.onload = () => { logo.hidden = false; };
      if (profile.activityIcon) logo.src = profile.activityIcon;
      else logo.removeAttribute('src');
    }
    section.hidden = !profile.activity_name || !recent || profile.status === 'invisible';
    document.querySelector('#editorActivityName').textContent = profile.activity_name || '';
    document.querySelector('#editorActivityDetails').textContent = profile.activity_name ? `Jogando Há ${activityElapsed(profile.activity_started_at)}` : '';
    const away = profile.activity_details === 'Ausente';
    const awayLabel = document.querySelector('#editorActivityTime');
    awayLabel.textContent = away ? 'Ausente' : '';
    awayLabel.hidden = !away;
  }

  window.setInterval(renderActivity, 1000);

  function showAccountDetails(profile) {
    if (Object.prototype.hasOwnProperty.call(profile, 'activity_name')) {
      activityProfile = { ...(activityProfile || {}), ...profile };
      renderActivity();
    }
    if (Object.prototype.hasOwnProperty.call(profile, 'avatar_url')) {
      showAvatar(document.querySelector('.avatar > span'), profile.avatar_url);
      for (const target of document.querySelectorAll('.small-avatar, .avatar-sample')) showAvatar(target, profile.avatar_url, true);
      document.querySelector('#avatarCard')?.classList.toggle('has-image', !!profile.avatar_url);
      document.querySelector('[data-action="avatar-remove"]').hidden = !profile.avatar_url;
    }
    if (Object.prototype.hasOwnProperty.call(profile, 'banner_url')) {
      document.querySelector('.banner').style.backgroundImage = profile.banner_url ? `url("${profile.banner_url}")` : '';
      showBannerThumbnail(profile.banner_url);
      document.querySelector('#bannerUploadPreview')?.classList.toggle('has-image', !!profile.banner_url);
      document.querySelector('#bannerCard')?.classList.toggle('has-image', !!profile.banner_url);
      document.querySelector('[data-action="banner-remove"]').hidden = !profile.banner_url;
    }
    if (profile.created_at) {
      const section = [...document.querySelectorAll('.detail')].find(item => item.querySelector('h3')?.textContent === 'Membro desde');
      const date = new Date(profile.created_at);
      if (section && !Number.isNaN(date.getTime())) section.querySelector('p').textContent = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
    }
  }

  persist = () => {
    if (!accountId) return;
    try { localStorage.setItem(`polcord.profile-editor.${accountId}`, JSON.stringify(state)); } catch (_) { /* Storage may be unavailable. */ }
  };

  commit = message => {
    if (message === 'Perfil restaurado' && accountProfile) {
      state.name = accountProfile.display_name || accountProfile.username || 'Usuário';
      state.username = accountProfile.username || '';
      state.status = accountProfile.status || 'online';
      state.thought = accountProfile.custom_status || '';
    }
    originalCommit(message);
    const next = currentProfile();
    if (savedProfile && (next.name !== savedProfile.name || next.username !== savedProfile.username || next.status !== savedProfile.status)) {
      savedProfile = next;
      window.parent.postMessage({ type: 'polcord-profile-update', profile: next }, location.origin);
    }
    const appearance = currentAppearance();
    const appearanceJson = JSON.stringify(appearance);
    if (appearanceJson !== savedAppearance) {
      savedAppearance = appearanceJson;
      window.parent.postMessage({ type: 'polcord-profile-appearance-update', appearance }, location.origin);
    }
    if (Object.prototype.hasOwnProperty.call(accountProfile || {}, 'custom_status') && savedThought !== state.thought) {
      savedThought = state.thought;
      window.parent.postMessage({ type: 'polcord-profile-recado-update', text: state.thought }, location.origin);
    }
  };

  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if (event.data?.type === 'polcord-profile-suspend') {
      window.suspendMusicEditor?.();
      active = 'profile';
      renderTab();
      return;
    }
    if (event.data?.type === 'polcord-profile-avatar-update') {
      if (typeof event.data.avatarUrl === 'string' || event.data.avatarUrl === null) showAccountDetails({ avatar_url: event.data.avatarUrl });
      return;
    }
    if (event.data?.type === 'polcord-profile-banner-update') {
      if (typeof event.data.bannerUrl === 'string' || event.data.bannerUrl === null) showAccountDetails({ banner_url: event.data.bannerUrl });
      return;
    }
    if (event.data?.type === 'polcord-profile-activity-update') {
      if (event.data.profile?.id === accountId) showAccountDetails(event.data.profile);
      return;
    }
    if (event.data?.type !== 'polcord-profile-init') return;
    const profile = event.data.profile;
    if (!profile || typeof profile.id !== 'string') return;
    accountId = profile.id;
    accountProfile = profile;
    let local = {};
    try { local = JSON.parse(localStorage.getItem(`polcord.profile-editor.${accountId}`) || '{}') || {}; } catch (_) { /* Ignore malformed saved state. */ }
    delete local.note;
    state = {
      ...defaults(), ...local,
      name: profile.display_name || profile.username || 'Usuário',
      username: profile.username || '',
      status: profile.status || 'online',
      thought: profile.custom_status || '',
      pronouns: Object.prototype.hasOwnProperty.call(profile, 'pronouns') ? profile.pronouns || '' : local.pronouns || '',
      region: Object.prototype.hasOwnProperty.call(profile, 'profile_tag') ? profile.profile_tag || '' : local.region || '',
      bio: Object.prototype.hasOwnProperty.call(profile, 'bio') ? profile.bio || '' : local.bio || '',
      music: Object.prototype.hasOwnProperty.call(profile, 'music_provider') || Object.prototype.hasOwnProperty.call(profile, 'music_video_id')
        ? profile.music_provider === 'spotify' ? profile.music_spotify_id ? { provider: 'spotify', spotifyId: profile.music_spotify_id, title: profile.music_title || '', channel: profile.music_channel || '', imageUrl: profile.music_image_url || '', externalUrl: profile.music_external_url || '', progressSeconds: profile.music_progress_seconds, isPlaying: profile.music_is_playing } : null
          : profile.music_video_id ? { provider: 'youtube', videoId: profile.music_video_id, title: profile.music_title || '', channel: profile.music_channel || '', clipSeconds: profile.music_clip_seconds ?? (local.music?.videoId === profile.music_video_id ? local.music.clipSeconds : 30), startSeconds: profile.music_start_seconds ?? (local.music?.videoId === profile.music_video_id ? local.music.startSeconds : 0), durationSeconds: profile.music_duration_seconds ?? (local.music?.videoId === profile.music_video_id ? local.music.durationSeconds : null), lyricsOverride: profile.music_lyrics_override ?? (local.music?.videoId === profile.music_video_id ? local.music.lyricsOverride : '') } : null
        : local.music || null,
      serverTags: Array.isArray(profile.serverTags) ? profile.serverTags : [],
    };
    persist();
    savedProfile = currentProfile();
    savedAppearance = JSON.stringify(currentAppearance());
    savedThought = state.thought;
    render();
    showAccountDetails(profile);
    window.parent.postMessage({ type: 'polcord-profile-appearance-update', appearance: currentAppearance() }, location.origin);
    document.body.style.visibility = 'visible';
    window.parent.postMessage({ type: 'polcord-profile-ready', accountId }, location.origin);
  });

  document.addEventListener('click', event => {
    const remove = event.target.closest('[data-action="avatar-remove"], [data-action="banner-remove"]');
    if (remove) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.parent.postMessage({ type: remove.dataset.action === 'banner-remove' ? 'polcord-profile-banner-remove' : 'polcord-profile-avatar-remove' }, location.origin);
      return;
    }
    const picker = event.target.closest('[data-action="avatar-upload"], [data-action="banner-upload"]');
    if (picker) {
      event.preventDefault();
      event.stopImmediatePropagation();
      document.querySelector(picker.dataset.action === 'banner-upload' ? '#bannerFile' : '#avatarFile').click();
      return;
    }
    if (!event.target.closest('[data-action="close"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.parent.postMessage({ type: 'polcord-profile-close' }, location.origin);
  }, true);

  for (const [inputId, type] of [['avatarFile', 'polcord-profile-avatar-upload'], ['bannerFile', 'polcord-profile-banner-upload']]) {
    document.querySelector(`#${inputId}`).addEventListener('change', event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        toast('Use JPEG, PNG ou GIF de até 10 MB.');
        return;
      }
      window.parent.postMessage({ type, file }, location.origin);
    });
  }

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.querySelector('#dialog')?.open || !document.querySelector('#popup')?.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.parent.postMessage({ type: 'polcord-profile-close' }, location.origin);
  }, true);
})();
