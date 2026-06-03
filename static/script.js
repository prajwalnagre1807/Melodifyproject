/**
 * ============================================================
 * Melodify Music Player - Main JavaScript Controller
 * Handles: Audio playback (YouTube + Local), UI interactions,
 *          API calls, playlists, favorites, search, and controls.
 * ============================================================
 */

// ==================== STATE ====================
let currentSongIndex = -1;
let isPlaying = false;
let isShuffle = false;
let repeatMode = 0; // 0 = off, 1 = repeat all, 2 = repeat one
let currentVolume = 70; // YouTube uses 0-100
let isMuted = false;
let songQueue = [...SONGS_DATA]; // Current playback queue
let favIds = new Set(FAV_IDS); // Track favorites locally
let contextMenuSongId = null; // For context menu actions
let currentView = 'home';

// YouTube Player State
let ytPlayer = null;
let ytReady = false;
let isYouTubeSource = false; // Is current song a YouTube song?
let ytProgressInterval = null; // Interval for polling YT progress

// DOM Elements
const audio = document.getElementById('audioPlayer');
const playPauseIcon = document.getElementById('playPauseIcon');
const progressBarFill = document.getElementById('progressBarFill');
const progressBarWrapper = document.getElementById('progressBarWrapper');
const currentTimeEl = document.getElementById('currentTime');
const totalTimeEl = document.getElementById('totalTime');
const nowPlayingTitle = document.getElementById('nowPlayingTitle');
const nowPlayingArtist = document.getElementById('nowPlayingArtist');
const nowPlayingCover = document.getElementById('nowPlayingCover');
const nowPlayingFav = document.getElementById('nowPlayingFav');
const volumeSliderFill = document.getElementById('volumeSliderFill');
const volumeIcon = document.getElementById('volumeIcon');
const toastContainer = document.getElementById('toastContainer');


// ==================== YOUTUBE IFRAME API ====================

/**
 * Called automatically by the YouTube IFrame API when ready.
 * Creates a hidden YT.Player instance for audio-only playback.
 */
function onYouTubeIframeAPIReady() {
    ytPlayer = new YT.Player('youtubePlayer', {
        height: '120',
        width: '200',
        playerVars: {
            'autoplay': 0,
            'controls': 0,
            'disablekb': 1,
            'fs': 0,
            'modestbranding': 1,
            'rel': 0,
            'showinfo': 0,
            'origin': window.location.origin
        },
        events: {
            'onReady': onYTPlayerReady,
            'onStateChange': onYTPlayerStateChange,
            'onError': onYTPlayerError
        }
    });
}

function onYTPlayerReady(event) {
    ytReady = true;
    ytPlayer.setVolume(currentVolume);
    console.log('[YT] YouTube player ready');
}

function onYTPlayerStateChange(event) {
    if (event.data === YT.PlayerState.ENDED) {
        stopYTProgressPolling();
        handleSongEnd();
    } else if (event.data === YT.PlayerState.PLAYING) {
        isPlaying = true;
        updatePlayPauseUI();
        startYTProgressPolling();
    } else if (event.data === YT.PlayerState.PAUSED) {
        isPlaying = false;
        updatePlayPauseUI();
        stopYTProgressPolling();
    }
}

function onYTPlayerError(event) {
    console.warn('[YT] Player error:', event.data);
    showToast('Could not play this song from YouTube', 'fa-exclamation-triangle');
}

/**
 * Poll YouTube player for current time and update progress bar
 */
function startYTProgressPolling() {
    stopYTProgressPolling();
    ytProgressInterval = setInterval(() => {
        if (ytPlayer && isYouTubeSource && typeof ytPlayer.getCurrentTime === 'function') {
            const current = ytPlayer.getCurrentTime();
            const duration = ytPlayer.getDuration();
            if (duration > 0) {
                const percent = (current / duration) * 100;
                progressBarFill.style.width = `${percent}%`;
                currentTimeEl.textContent = formatTime(current);
                totalTimeEl.textContent = formatTime(duration);
            }
        }
    }, 500);
}

function stopYTProgressPolling() {
    if (ytProgressInterval) {
        clearInterval(ytProgressInterval);
        ytProgressInterval = null;
    }
}


// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', () => {
    // Set initial volume
    audio.volume = currentVolume / 100;
    updateVolumeUI();

    // Audio event listeners (for local file fallback)
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('ended', handleSongEnd);
    audio.addEventListener('loadedmetadata', updateTotalTime);
    audio.addEventListener('error', handleAudioError);

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyboard);

    // Close context menu on click elsewhere
    document.addEventListener('click', (e) => {
        const ctx = document.getElementById('contextMenu');
        if (!ctx.contains(e.target)) {
            ctx.classList.remove('show');
        }
    });

    // Progress bar drag support
    setupProgressDrag();
    setupVolumeDrag();

    // Navigation
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const view = item.dataset.view;
            switchView(view);
        });
    });
});


// ==================== NAVIGATION ====================

/**
 * Switch between different views (Home, Library, Favorites, Search)
 */
function switchView(viewName) {
    currentView = viewName;

    // Update nav items
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.view === viewName);
    });

    // Update view sections
    document.querySelectorAll('.view-section').forEach(el => {
        el.classList.remove('active');
    });
    const target = document.getElementById(`view-${viewName}`);
    if (target) {
        target.classList.add('active');
    }

    // Update header title
    const titles = {
        'home': 'Home',
        'library': 'Library',
        'favorites': 'Favorites',
        'search': 'Search',
        'playlist-detail': 'Playlist'
    };
    document.getElementById('viewTitle').textContent = titles[viewName] || 'Melodify';

    // Focus search input when switching to search
    if (viewName === 'search') {
        document.getElementById('searchInput').focus();
    }

    // Refresh favorites view
    if (viewName === 'favorites') {
        refreshFavoritesView();
    }
}


// ==================== AUDIO PLAYBACK ====================

/**
 * Play a song by its database ID
 */
function playSong(songId) {
    const song = SONGS_DATA.find(s => s.id === songId);
    if (!song) return;

    // Find index in the current queue
    const queueIndex = songQueue.findIndex(s => s.id === songId);
    if (queueIndex !== -1) {
        currentSongIndex = queueIndex;
    } else {
        // If song isn't in current queue, reset queue to all songs
        songQueue = [...SONGS_DATA];
        currentSongIndex = songQueue.findIndex(s => s.id === songId);
    }

    loadAndPlaySong(song);
}

/**
 * Load a song into the audio player and start playback.
 * Supports both YouTube (via IFrame API) and local MP3 files.
 */
function loadAndPlaySong(song) {
    // Stop any current playback first
    stopYTProgressPolling();
    if (isYouTubeSource && ytPlayer && typeof ytPlayer.stopVideo === 'function') {
        ytPlayer.stopVideo();
    } else {
        audio.pause();
        audio.src = '';
    }

    // Update Now Playing UI
    nowPlayingTitle.textContent = song.title;
    nowPlayingArtist.textContent = song.artist;

    // Update cover image - use actual cover if available
    const coverImg = song.cover_image && song.cover_image !== 'default_cover.jpg'
        ? `/static/images/${song.cover_image}`
        : null;

    if (coverImg) {
        nowPlayingCover.innerHTML = `
            <img src="${coverImg}" alt="${song.title}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;">
        `;
    } else {
        const hue = (song.id * 37) % 360;
        nowPlayingCover.innerHTML = `
            <div style="width:100%;height:100%;background:linear-gradient(135deg, hsl(${hue}, 60%, 25%), hsl(${(hue + 60) % 360}, 70%, 35%));display:flex;align-items:center;justify-content:center;font-size:22px;color:rgba(255,255,255,0.6);">
                <i class="fas fa-music"></i>
            </div>
        `;
    }

    // Update favorite button
    if (favIds.has(song.id)) {
        nowPlayingFav.classList.add('favorited');
    } else {
        nowPlayingFav.classList.remove('favorited');
    }

    // Highlight active song in lists
    highlightActiveSong(song.id);

    // Update card covers
    updateCardCovers();

    // Determine playback source: YouTube or local file
    const youtubeId = song.youtube_id;

    if (youtubeId && youtubeId.length > 3 && ytReady) {
        // ---- YouTube Playback ----
        isYouTubeSource = true;
        audio.pause();
        audio.src = '';

        ytPlayer.loadVideoById(youtubeId);
        ytPlayer.setVolume(isMuted ? 0 : currentVolume);
        isPlaying = true;
        updatePlayPauseUI();
        recordRecentlyPlayed(song.id);
        showToast(`Now playing: ${song.title}`, 'fa-play');
    } else if (song.file_path && song.file_path.length > 0) {
        // ---- Local File Playback ----
        isYouTubeSource = false;
        audio.src = `/static/songs/${song.file_path}`;
        audio.play()
            .then(() => {
                isPlaying = true;
                updatePlayPauseUI();
                recordRecentlyPlayed(song.id);
            })
            .catch(err => {
                console.warn('Playback failed:', err.message);
                isPlaying = true;
                updatePlayPauseUI();
                recordRecentlyPlayed(song.id);
                showToast(`Now playing: ${song.title}`, 'fa-play');
            });
    } else {
        // No valid source
        showToast('No audio source available for this song', 'fa-exclamation-circle');
    }
}

/**
 * Toggle between play and pause
 */
function togglePlayPause() {
    if (currentSongIndex === -1) {
        // Nothing loaded, play the first song
        if (songQueue.length > 0) {
            currentSongIndex = 0;
            loadAndPlaySong(songQueue[0]);
        }
        return;
    }

    if (isYouTubeSource && ytPlayer && typeof ytPlayer.getPlayerState === 'function') {
        // YouTube toggle
        const state = ytPlayer.getPlayerState();
        if (state === YT.PlayerState.PLAYING) {
            ytPlayer.pauseVideo();
        } else {
            ytPlayer.playVideo();
        }
    } else {
        // Local file toggle
        if (isPlaying) {
            audio.pause();
            isPlaying = false;
        } else {
            audio.play().catch(() => { });
            isPlaying = true;
        }
        updatePlayPauseUI();
    }
}

/**
 * Play next song in the queue
 */
function nextSong() {
    if (songQueue.length === 0) return;

    if (isShuffle) {
        let newIndex;
        do {
            newIndex = Math.floor(Math.random() * songQueue.length);
        } while (newIndex === currentSongIndex && songQueue.length > 1);
        currentSongIndex = newIndex;
    } else {
        currentSongIndex = (currentSongIndex + 1) % songQueue.length;
    }

    loadAndPlaySong(songQueue[currentSongIndex]);
}

/**
 * Play previous song in the queue
 */
function prevSong() {
    if (songQueue.length === 0) return;

    // If more than 3 seconds into song, restart it
    const currentTime = isYouTubeSource && ytPlayer && typeof ytPlayer.getCurrentTime === 'function'
        ? ytPlayer.getCurrentTime()
        : audio.currentTime;

    if (currentTime > 3) {
        if (isYouTubeSource && ytPlayer) {
            ytPlayer.seekTo(0, true);
        } else {
            audio.currentTime = 0;
        }
        return;
    }

    if (isShuffle) {
        let newIndex;
        do {
            newIndex = Math.floor(Math.random() * songQueue.length);
        } while (newIndex === currentSongIndex && songQueue.length > 1);
        currentSongIndex = newIndex;
    } else {
        currentSongIndex = (currentSongIndex - 1 + songQueue.length) % songQueue.length;
    }

    loadAndPlaySong(songQueue[currentSongIndex]);
}

/**
 * Handle song ending based on repeat mode
 */
function handleSongEnd() {
    stopYTProgressPolling();
    if (repeatMode === 2) {
        // Repeat one
        if (isYouTubeSource && ytPlayer) {
            ytPlayer.seekTo(0, true);
            ytPlayer.playVideo();
        } else {
            audio.currentTime = 0;
            audio.play().catch(() => { });
        }
    } else if (repeatMode === 1) {
        // Repeat all
        nextSong();
    } else {
        // No repeat - play next if not at end
        if (currentSongIndex < songQueue.length - 1) {
            nextSong();
        } else {
            isPlaying = false;
            updatePlayPauseUI();
        }
    }
}

/**
 * Handle audio loading errors gracefully
 */
function handleAudioError() {
    // Silently handle - mp3 files may not exist in demo
    console.log('Audio file not found - running in demo mode');
}


// ==================== PROGRESS BAR ====================

/**
 * Update the progress bar and time displays
 */
function updateProgress() {
    if (!audio.duration || isNaN(audio.duration)) return;

    const percent = (audio.currentTime / audio.duration) * 100;
    progressBarFill.style.width = `${percent}%`;
    currentTimeEl.textContent = formatTime(audio.currentTime);
}

/**
 * Update total time display when metadata loads
 */
function updateTotalTime() {
    if (!isNaN(audio.duration)) {
        totalTimeEl.textContent = formatTime(audio.duration);
    }
}

/**
 * Seek to a position in the song
 */
function seekTo(event) {
    const rect = progressBarWrapper.getBoundingClientRect();
    const percent = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));

    if (isYouTubeSource && ytPlayer && typeof ytPlayer.getDuration === 'function') {
        const duration = ytPlayer.getDuration();
        if (duration > 0) {
            ytPlayer.seekTo(percent * duration, true);
            progressBarFill.style.width = `${percent * 100}%`;
        }
    } else {
        if (!audio.duration) return;
        audio.currentTime = percent * audio.duration;
    }
}

/**
 * Setup drag-to-seek on progress bar
 */
function setupProgressDrag() {
    let isDragging = false;

    progressBarWrapper.addEventListener('mousedown', (e) => {
        isDragging = true;
        seekTo(e);
    });

    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            seekTo(e);
        }
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
    });
}


// ==================== VOLUME CONTROLS ====================

/**
 * Set volume from click on volume slider
 */
function setVolume(event) {
    const wrapper = document.getElementById('volumeSliderWrapper');
    const rect = wrapper.getBoundingClientRect();
    let percent = (event.clientX - rect.left) / rect.width;
    percent = Math.max(0, Math.min(1, percent));
    currentVolume = Math.round(percent * 100); // 0-100
    audio.volume = currentVolume / 100;
    if (ytPlayer && typeof ytPlayer.setVolume === 'function') {
        ytPlayer.setVolume(currentVolume);
    }
    isMuted = false;
    updateVolumeUI();
}

/**
 * Setup drag on volume slider
 */
function setupVolumeDrag() {
    const wrapper = document.getElementById('volumeSliderWrapper');
    let isDragging = false;

    wrapper.addEventListener('mousedown', (e) => {
        isDragging = true;
        setVolume(e);
    });

    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            setVolume(e);
        }
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
    });
}

/**
 * Toggle mute/unmute
 */
function toggleMute() {
    if (isMuted) {
        audio.volume = currentVolume / 100;
        if (ytPlayer && typeof ytPlayer.unMute === 'function') {
            ytPlayer.unMute();
            ytPlayer.setVolume(currentVolume);
        }
        isMuted = false;
    } else {
        audio.volume = 0;
        if (ytPlayer && typeof ytPlayer.mute === 'function') {
            ytPlayer.mute();
        }
        isMuted = true;
    }
    updateVolumeUI();
}

/**
 * Update volume slider and icon visuals
 */
function updateVolumeUI() {
    const percent = isMuted ? 0 : currentVolume;
    volumeSliderFill.style.width = `${percent}%`;

    if (isMuted || currentVolume === 0) {
        volumeIcon.className = 'fas fa-volume-xmark';
    } else if (currentVolume < 30) {
        volumeIcon.className = 'fas fa-volume-low';
    } else if (currentVolume < 70) {
        volumeIcon.className = 'fas fa-volume-low';
    } else {
        volumeIcon.className = 'fas fa-volume-high';
    }
}


// ==================== SHUFFLE & REPEAT ====================

function toggleShuffle() {
    isShuffle = !isShuffle;
    document.getElementById('btnShuffle').classList.toggle('active', isShuffle);
    showToast(isShuffle ? 'Shuffle enabled' : 'Shuffle disabled', 'fa-shuffle');
}

function toggleRepeat() {
    repeatMode = (repeatMode + 1) % 3;
    const btn = document.getElementById('btnRepeat');
    const icon = btn.querySelector('i');

    btn.classList.toggle('active', repeatMode > 0);
    if (repeatMode === 2) {
        icon.className = 'fas fa-repeat';
        btn.style.position = 'relative';
        showToast('Repeat one', 'fa-repeat');
    } else if (repeatMode === 1) {
        icon.className = 'fas fa-repeat';
        showToast('Repeat all', 'fa-repeat');
    } else {
        icon.className = 'fas fa-repeat';
        showToast('Repeat off', 'fa-repeat');
    }
}


// ==================== FAVORITES ====================

/**
 * Toggle a song's favorite status
 */
async function toggleFavorite(songId, buttonEl) {
    try {
        const resp = await fetch('/api/favorites/toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ song_id: songId })
        });
        const data = await resp.json();

        if (data.is_favorite) {
            favIds.add(songId);
            if (buttonEl) buttonEl.classList.add('favorited');
            showToast('Added to favorites', 'fa-heart');
        } else {
            favIds.delete(songId);
            if (buttonEl) buttonEl.classList.remove('favorited');
            showToast('Removed from favorites', 'fa-heart-broken');
        }

        // Update all instances of this song's fav button
        document.querySelectorAll(`[id="fav-btn-${songId}"]`).forEach(btn => {
            btn.classList.toggle('favorited', data.is_favorite);
        });

        // Update now-playing fav button if this is the current song
        if (currentSongIndex >= 0 && songQueue[currentSongIndex]?.id === songId) {
            nowPlayingFav.classList.toggle('favorited', data.is_favorite);
        }
    } catch (err) {
        console.error('Failed to toggle favorite:', err);
    }
}

/**
 * Toggle favorite for the currently playing song
 */
function toggleCurrentFavorite() {
    if (currentSongIndex < 0) return;
    const song = songQueue[currentSongIndex];
    if (song) {
        toggleFavorite(song.id, null);
        nowPlayingFav.classList.toggle('favorited');
    }
}

/**
 * Refresh the favorites view with current data
 */
async function refreshFavoritesView() {
    try {
        const resp = await fetch('/api/favorites');
        const favorites = await resp.json();
        const container = document.getElementById('favoritesContent');

        if (favorites.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-heart"></i>
                    <h3>No favorites yet</h3>
                    <p>Start adding songs you love by clicking the heart icon.</p>
                </div>`;
            return;
        }

        let html = `
            <div class="songs-list">
                <div class="song-list-header">
                    <span>#</span><span>Title</span><span>Artist</span>
                    <span style="text-align:right">Duration</span><span></span>
                </div>`;

        favorites.forEach((song, i) => {
            html += `
                <div class="song-list-item" data-song-id="${song.id}" onclick="playSong(${song.id})">
                    <span class="song-list-num">${i + 1}</span>
                    <div class="song-list-info">
                        <div class="song-list-thumb">
                            <span class="thumb-placeholder"><i class="fas fa-music"></i></span>
                        </div>
                        <span class="song-list-title">${escapeHtml(song.title)}</span>
                    </div>
                    <span class="song-list-artist-col">${escapeHtml(song.artist)}</span>
                    <span class="song-list-duration">${song.duration}</span>
                    <div class="song-list-actions">
                        <button class="btn-fav favorited" onclick="event.stopPropagation(); toggleFavorite(${song.id}, this)">
                            <i class="fas fa-heart"></i>
                        </button>
                    </div>
                </div>`;
        });

        html += '</div>';
        container.innerHTML = html;
        highlightActiveSong(currentSongIndex >= 0 ? songQueue[currentSongIndex]?.id : null);
    } catch (err) {
        console.error('Failed to refresh favorites:', err);
    }
}


// ==================== SEARCH ====================

let searchTimeout;

/**
 * Handle search input with debounce
 */
function handleSearch(query) {
    clearTimeout(searchTimeout);

    if (query.trim().length === 0) {
        if (currentView === 'search') {
            document.getElementById('searchResults').innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-search"></i>
                    <h3>Search for music</h3>
                    <p>Find your favorite songs and artists.</p>
                </div>`;
        }
        return;
    }

    // Switch to search view
    if (currentView !== 'search') {
        switchView('search');
    }

    searchTimeout = setTimeout(async () => {
        try {
            const resp = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
            const results = await resp.json();
            renderSearchResults(results, query);
        } catch (err) {
            console.error('Search failed:', err);
        }
    }, 300);
}

/**
 * Render search results
 */
function renderSearchResults(results, query) {
    const container = document.getElementById('searchResults');

    if (results.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-search"></i>
                <h3>No results found</h3>
                <p>Try searching for something else.</p>
            </div>`;
        return;
    }

    let html = `
        <p style="color:var(--text-muted);font-size:13px;margin-bottom:20px;">
            Found ${results.length} result${results.length !== 1 ? 's' : ''} for "${escapeHtml(query)}"
        </p>
        <div class="songs-list">
            <div class="song-list-header">
                <span>#</span><span>Title</span><span>Artist</span>
                <span style="text-align:right">Duration</span><span></span>
            </div>`;

    results.forEach((song, i) => {
        const isFav = favIds.has(song.id);
        html += `
            <div class="song-list-item" data-song-id="${song.id}" onclick="playSong(${song.id})" oncontextmenu="showContextMenu(event, ${song.id})">
                <span class="song-list-num">${i + 1}</span>
                <div class="song-list-info">
                    <div class="song-list-thumb">
                        <span class="thumb-placeholder"><i class="fas fa-music"></i></span>
                    </div>
                    <span class="song-list-title">${highlightMatch(song.title, query)}</span>
                </div>
                <span class="song-list-artist-col">${highlightMatch(song.artist, query)}</span>
                <span class="song-list-duration">${song.duration}</span>
                <div class="song-list-actions">
                    <button class="btn-fav ${isFav ? 'favorited' : ''}" onclick="event.stopPropagation(); toggleFavorite(${song.id}, this)">
                        <i class="fas fa-heart"></i>
                    </button>
                </div>
            </div>`;
    });

    html += '</div>';
    container.innerHTML = html;
    highlightActiveSong(currentSongIndex >= 0 ? songQueue[currentSongIndex]?.id : null);
}

/**
 * Highlight matching text in search results
 */
function highlightMatch(text, query) {
    if (!query) return escapeHtml(text);
    const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
    return escapeHtml(text).replace(regex, '<span style="color:#a78bfa;font-weight:700;">$1</span>');
}


// ==================== PLAYLISTS ====================

/**
 * Open the create playlist modal
 */
function openCreatePlaylistModal() {
    const modal = document.getElementById('createPlaylistModal');
    modal.classList.add('active');
    document.getElementById('playlistNameInput').value = '';
    document.getElementById('playlistDescInput').value = '';
    setTimeout(() => document.getElementById('playlistNameInput').focus(), 200);
}

/**
 * Close the create playlist modal
 */
function closeCreatePlaylistModal() {
    document.getElementById('createPlaylistModal').classList.remove('active');
}

/**
 * Create a new playlist via API
 */
async function createPlaylist() {
    const name = document.getElementById('playlistNameInput').value.trim();
    const desc = document.getElementById('playlistDescInput').value.trim();

    if (!name) {
        showToast('Please enter a playlist name', 'fa-exclamation-circle');
        return;
    }

    try {
        const resp = await fetch('/api/playlists', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description: desc })
        });
        const data = await resp.json();

        if (data.playlist_id) {
            closeCreatePlaylistModal();
            showToast(`Playlist "${name}" created!`, 'fa-check');
            refreshPlaylists();
        }
    } catch (err) {
        console.error('Failed to create playlist:', err);
    }
}

/**
 * Refresh the sidebar playlists list
 */
async function refreshPlaylists() {
    try {
        const resp = await fetch('/api/playlists');
        const playlists = await resp.json();

        const container = document.getElementById('playlistsList');
        container.innerHTML = playlists.map(pl => `
            <div class="playlist-item" data-playlist-id="${pl.id}" onclick="loadPlaylist(${pl.id})">
                <div class="playlist-icon">
                    <i class="fas fa-music"></i>
                </div>
                <div class="playlist-info">
                    <div class="playlist-name">${escapeHtml(pl.name)}</div>
                    <div class="playlist-count">${pl.song_count} songs</div>
                </div>
            </div>
        `).join('');
    } catch (err) {
        console.error('Failed to refresh playlists:', err);
    }
}

/**
 * Load and display a playlist's songs
 */
async function loadPlaylist(playlistId) {
    try {
        const resp = await fetch(`/api/playlists/${playlistId}/songs`);
        const data = await resp.json();
        const { playlist, songs } = data;

        // Highlight active playlist in sidebar
        document.querySelectorAll('.playlist-item').forEach(el => {
            el.classList.toggle('active', parseInt(el.dataset.playlistId) === playlistId);
        });

        // Build detail view
        const container = document.getElementById('playlistDetailContent');
        let html = `
            <div class="playlist-detail-header">
                <div class="playlist-detail-cover">
                    <i class="fas fa-music"></i>
                </div>
                <div class="playlist-detail-info">
                    <h2>${escapeHtml(playlist.name)}</h2>
                    <div class="playlist-detail-meta">${songs.length} song${songs.length !== 1 ? 's' : ''}${playlist.description ? ' · ' + escapeHtml(playlist.description) : ''}</div>
                    <div class="playlist-detail-actions">
                        <button class="btn-playlist-action btn-play-all" onclick="playPlaylist(${playlistId})">
                            <i class="fas fa-play"></i>&nbsp; Play All
                        </button>
                        <button class="btn-playlist-action btn-delete-playlist" onclick="deletePlaylist(${playlistId})">
                            <i class="fas fa-trash"></i>&nbsp; Delete
                        </button>
                    </div>
                </div>
            </div>`;

        if (songs.length === 0) {
            html += `
                <div class="empty-state">
                    <i class="fas fa-music"></i>
                    <h3>This playlist is empty</h3>
                    <p>Right-click on any song and add it to this playlist.</p>
                </div>`;
        } else {
            html += `
                <div class="songs-list">
                    <div class="song-list-header">
                        <span>#</span><span>Title</span><span>Artist</span>
                        <span style="text-align:right">Duration</span><span></span>
                    </div>`;

            songs.forEach((song, i) => {
                const isFav = favIds.has(song.id);
                html += `
                    <div class="song-list-item" data-song-id="${song.id}" onclick="playSong(${song.id})">
                        <span class="song-list-num">${i + 1}</span>
                        <div class="song-list-info">
                            <div class="song-list-thumb">
                                <span class="thumb-placeholder"><i class="fas fa-music"></i></span>
                            </div>
                            <span class="song-list-title">${escapeHtml(song.title)}</span>
                        </div>
                        <span class="song-list-artist-col">${escapeHtml(song.artist)}</span>
                        <span class="song-list-duration">${song.duration}</span>
                        <div class="song-list-actions">
                            <button class="btn-fav ${isFav ? 'favorited' : ''}" onclick="event.stopPropagation(); toggleFavorite(${song.id}, this)">
                                <i class="fas fa-heart"></i>
                            </button>
                        </div>
                    </div>`;
            });

            html += '</div>';
        }

        container.innerHTML = html;
        switchView('playlist-detail');
        document.getElementById('viewTitle').textContent = playlist.name;
    } catch (err) {
        console.error('Failed to load playlist:', err);
    }
}

/**
 * Play all songs in a playlist
 */
async function playPlaylist(playlistId) {
    try {
        const resp = await fetch(`/api/playlists/${playlistId}/songs`);
        const data = await resp.json();

        if (data.songs.length > 0) {
            songQueue = data.songs;
            currentSongIndex = 0;
            loadAndPlaySong(songQueue[0]);
            showToast('Playing playlist', 'fa-play');
        }
    } catch (err) {
        console.error('Failed to play playlist:', err);
    }
}

/**
 * Delete a playlist
 */
async function deletePlaylist(playlistId) {
    if (!confirm('Are you sure you want to delete this playlist?')) return;

    try {
        await fetch(`/api/playlists/${playlistId}`, { method: 'DELETE' });
        showToast('Playlist deleted', 'fa-trash');
        refreshPlaylists();
        switchView('home');
    } catch (err) {
        console.error('Failed to delete playlist:', err);
    }
}


// ==================== CONTEXT MENU ====================

/**
 * Show right-click context menu for a song
 */
function showContextMenu(event, songId) {
    event.preventDefault();
    event.stopPropagation();
    contextMenuSongId = songId;

    const menu = document.getElementById('contextMenu');

    // Load playlists for "Add to playlist" options
    loadContextPlaylists();

    // Position menu
    menu.style.left = `${event.clientX}px`;
    menu.style.top = `${event.clientY}px`;

    // Ensure menu doesn't go off screen
    const menuRect = menu.getBoundingClientRect();
    if (event.clientX + 220 > window.innerWidth) {
        menu.style.left = `${event.clientX - 220}px`;
    }
    if (event.clientY + 300 > window.innerHeight) {
        menu.style.top = `${event.clientY - 200}px`;
    }

    menu.classList.add('show');
}

/**
 * Load user's playlists into the context menu
 */
async function loadContextPlaylists() {
    try {
        const resp = await fetch('/api/playlists');
        const playlists = await resp.json();
        const container = document.getElementById('contextPlaylistItems');

        if (playlists.length === 0) {
            container.innerHTML = `
                <div class="context-menu-item" onclick="openCreatePlaylistModal(); document.getElementById('contextMenu').classList.remove('show');">
                    <i class="fas fa-plus"></i>
                    <span>Create Playlist</span>
                </div>`;
            return;
        }

        let html = `
            <div style="padding:6px 14px 4px;font-size:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;font-weight:600;">
                Add to Playlist
            </div>`;

        playlists.forEach(pl => {
            html += `
                <div class="context-menu-item" onclick="addSongToPlaylist(${pl.id}, contextMenuSongId)">
                    <i class="fas fa-music"></i>
                    <span>${escapeHtml(pl.name)}</span>
                </div>`;
        });

        container.innerHTML = html;
    } catch (err) {
        console.error('Failed to load context playlists:', err);
    }
}

/**
 * Add a song to a playlist from context menu
 */
async function addSongToPlaylist(playlistId, songId) {
    document.getElementById('contextMenu').classList.remove('show');

    try {
        const resp = await fetch(`/api/playlists/${playlistId}/songs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ song_id: songId })
        });
        const data = await resp.json();

        if (data.status === 'added') {
            showToast('Added to playlist', 'fa-check');
            refreshPlaylists();
        } else {
            showToast('Already in playlist', 'fa-info-circle');
        }
    } catch (err) {
        console.error('Failed to add to playlist:', err);
    }
}

function addToQueueFromContext() {
    document.getElementById('contextMenu').classList.remove('show');
    if (contextMenuSongId) {
        const song = SONGS_DATA.find(s => s.id === contextMenuSongId);
        if (song) {
            // Insert after current song in queue
            const insertAt = currentSongIndex + 1;
            songQueue.splice(insertAt, 0, song);
            showToast(`"${song.title}" plays next`, 'fa-list');
        }
    }
}

function toggleFavoriteFromContext() {
    document.getElementById('contextMenu').classList.remove('show');
    if (contextMenuSongId) {
        toggleFavorite(contextMenuSongId, document.getElementById(`fav-btn-${contextMenuSongId}`));
    }
}


// ==================== UI HELPERS ====================

/**
 * Update play/pause button icon
 */
function updatePlayPauseUI() {
    playPauseIcon.className = isPlaying ? 'fas fa-pause' : 'fas fa-play';
}

/**
 * Highlight the currently playing song in song lists
 */
function highlightActiveSong(songId) {
    document.querySelectorAll('.song-list-item').forEach(el => {
        el.classList.toggle('playing', parseInt(el.dataset.songId) === songId);
    });
}

/**
 * Update song card covers with unique gradients
 */
function updateCardCovers() {
    document.querySelectorAll('.song-card').forEach(card => {
        const id = parseInt(card.dataset.songId);
        const hue = (id * 37) % 360;
        const coverPlaceholder = card.querySelector('.cover-placeholder');
        if (coverPlaceholder) {
            coverPlaceholder.parentElement.style.background =
                `linear-gradient(135deg, hsl(${hue}, 50%, 20%), hsl(${(hue + 60) % 360}, 60%, 30%))`;
        }
    });

    // Also update list thumbs
    document.querySelectorAll('.song-list-item').forEach(item => {
        const id = parseInt(item.dataset.songId);
        const hue = (id * 37) % 360;
        const thumb = item.querySelector('.song-list-thumb');
        if (thumb) {
            thumb.style.background =
                `linear-gradient(135deg, hsl(${hue}, 50%, 20%), hsl(${(hue + 60) % 360}, 60%, 30%))`;
        }
    });

    // Update recently played cards
    document.querySelectorAll('.recently-card').forEach((card, i) => {
        const hue = (i * 53 + 20) % 360;
        const cover = card.querySelector('.recently-card-cover');
        if (cover) {
            cover.style.background =
                `linear-gradient(135deg, hsl(${hue}, 50%, 20%), hsl(${(hue + 60) % 360}, 60%, 30%))`;
        }
    });
}

/**
 * Record a song as recently played
 */
async function recordRecentlyPlayed(songId) {
    try {
        await fetch('/api/recently-played', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ song_id: songId })
        });
    } catch (err) {
        // Silently fail
    }
}


// ==================== KEYBOARD SHORTCUTS ====================

function handleKeyboard(e) {
    // Don't capture when typing in input fields
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    switch (e.code) {
        case 'Space':
            e.preventDefault();
            togglePlayPause();
            break;
        case 'ArrowRight':
            if (e.shiftKey) {
                nextSong();
            } else if (isYouTubeSource && ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
                const ct = ytPlayer.getCurrentTime();
                const dur = ytPlayer.getDuration();
                ytPlayer.seekTo(Math.min(ct + 5, dur), true);
            } else if (audio.duration) {
                audio.currentTime = Math.min(audio.currentTime + 5, audio.duration);
            }
            break;
        case 'ArrowLeft':
            if (e.shiftKey) {
                prevSong();
            } else if (isYouTubeSource && ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
                const ct = ytPlayer.getCurrentTime();
                ytPlayer.seekTo(Math.max(ct - 5, 0), true);
            } else {
                audio.currentTime = Math.max(audio.currentTime - 5, 0);
            }
            break;
        case 'ArrowUp':
            e.preventDefault();
            currentVolume = Math.min(currentVolume + 5, 100);
            audio.volume = currentVolume / 100;
            if (ytPlayer && typeof ytPlayer.setVolume === 'function') ytPlayer.setVolume(currentVolume);
            isMuted = false;
            updateVolumeUI();
            break;
        case 'ArrowDown':
            e.preventDefault();
            currentVolume = Math.max(currentVolume - 5, 0);
            audio.volume = currentVolume / 100;
            if (ytPlayer && typeof ytPlayer.setVolume === 'function') ytPlayer.setVolume(currentVolume);
            isMuted = false;
            updateVolumeUI();
            break;
        case 'KeyM':
            toggleMute();
            break;
        case 'KeyS':
            toggleShuffle();
            break;
        case 'KeyR':
            toggleRepeat();
            break;
    }
}


// ==================== TOAST NOTIFICATIONS ====================

/**
 * Show a brief notification toast
 */
function showToast(message, icon = 'fa-info-circle') {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<i class="fas ${icon}"></i> ${escapeHtml(message)}`;
    toastContainer.appendChild(toast);

    // Remove after animation
    setTimeout(() => {
        if (toast.parentNode) {
            toast.parentNode.removeChild(toast);
        }
    }, 3200);
}


// ==================== UTILITY FUNCTIONS ====================

/**
 * Format seconds to mm:ss
 */
function formatTime(seconds) {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * HTML escape to prevent XSS
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Escape string for use in regex
 */
function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


// ==================== INITIAL SETUP ====================

// Apply colored gradients to cards on load
setTimeout(updateCardCovers, 100);
