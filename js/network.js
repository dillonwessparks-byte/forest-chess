// Free P2P WebRTC Multiplayer via PeerJS
const ForestNetwork = (() => {
  let peer = null;
  let conn = null;
  let role = 'local'; // 'local' | 'host' | 'guest'
  let roomCode = '';
  let handlers = {
    onStatus: () => {},
    onConnected: () => {},
    onDisconnected: () => {},
    onMessage: () => {},
  };

  function generateRoomCode() {
    const num = Math.floor(1000 + Math.random() * 9000);
    return `FOREST-${num}`;
  }

  function toPeerId(code) {
    return `forest-chess-${code.trim().toUpperCase()}`;
  }

  function cleanup() {
    if (conn) {
      try { conn.close(); } catch (_) {}
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch (_) {}
      peer = null;
    }
  }

  function bindConnection(connection) {
    conn = connection;
    conn.on('open', () => {
      handlers.onStatus('Connected to opponent!');
      handlers.onConnected(role);
    });
    conn.on('data', (data) => {
      if (data && typeof data === 'object') {
        handlers.onMessage(data);
      }
    });
    conn.on('close', () => {
      handlers.onStatus('Opponent disconnected.');
      handlers.onDisconnected();
    });
    conn.on('error', (err) => {
      handlers.onStatus(`Connection error: ${err?.message || err}`);
    });
  }

  function createRoom() {
    if (typeof Peer === 'undefined') {
      handlers.onStatus('PeerJS failed to load. Check internet connection.');
      return null;
    }
    cleanup();
    role = 'host';
    roomCode = generateRoomCode();
    const peerId = toPeerId(roomCode);

    handlers.onStatus('Creating room...');
    peer = new Peer(peerId);

    peer.on('open', () => {
      handlers.onStatus(`Room ${roomCode} ready. Waiting for friend...`);
    });

    peer.on('connection', (incoming) => {
      if (conn && conn.open) {
        incoming.close();
        return;
      }
      bindConnection(incoming);
    });

    peer.on('error', (err) => {
      handlers.onStatus(`Host error: ${err?.type || err?.message || err}`);
    });

    return roomCode;
  }

  function joinRoom(code) {
    if (typeof Peer === 'undefined') {
      handlers.onStatus('PeerJS failed to load. Check internet connection.');
      return;
    }
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;

    cleanup();
    role = 'guest';
    roomCode = cleanCode;
    handlers.onStatus(`Joining ${cleanCode}...`);

    peer = new Peer();
    peer.on('open', () => {
      const connection = peer.connect(toPeerId(cleanCode), { reliable: true });
      bindConnection(connection);
    });

    peer.on('error', (err) => {
      handlers.onStatus(`Could not join ${cleanCode}: ${err?.type || err?.message || err}`);
    });
  }

  function send(payload) {
    if (conn && conn.open) {
      conn.send(payload);
    }
  }

  function disconnect() {
    cleanup();
    role = 'local';
    roomCode = '';
    handlers.onStatus('Not connected');
  }

  function setHandlers(newHandlers) {
    handlers = { ...handlers, ...newHandlers };
  }

  function getRole() {
    return role;
  }

  function isConnected() {
    return Boolean(conn && conn.open);
  }

  return {
    createRoom,
    joinRoom,
    send,
    disconnect,
    setHandlers,
    getRole,
    isConnected,
  };
})();
