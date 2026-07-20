import { app, BrowserWindow, ipcMain, desktopCapturer, dialog, screen } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { initMain } from 'electron-audio-loopback';

// Initialize loopback (overrides getDisplayMedia to capture system audio)
initMain();

// Optional flags (keep them, they don't harm)
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
app.commandLine.appendSwitch('enable-features', 'AllowLoopbackInPeerConnection,WebRtcAllowExternalAudioCapture');
app.setPath('userData', app.getPath('temp') + '/ilook-cache');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWin = null;
let iconWin = null;
let isQuitting = false;

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 850,
    height: 500,
    transparent: true,               // FIX: disable transparency
    // backgroundColor: '#222224',       // FIX: solid background
    alwaysOnTop: true,
    frame: false,
    resizable: true,
    movable: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      webviewTag: false,
      webSecurity: false,
    },
     icon: path.join(__dirname, '../public/ilookLogo.ico'),
  });

  mainWin.setContentProtection(true);

  // Load the appropriate URL
  if (process.env.NODE_ENV === 'development') {
    mainWin.loadURL('http://localhost:5173');
  } else {
    mainWin.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Ensure the window is shown after the content is ready
  mainWin.once('ready-to-show', () => {
    mainWin.show();
  });

  mainWin.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWin.hide();
      if (iconWin && !iconWin.isDestroyed()) iconWin.show();
    }
  });
}

function createIconWindow() {
  iconWin = new BrowserWindow({
    width: 80,
    height: 80,
    transparent: true,                // mini icon can be transparent
    alwaysOnTop: true,
    frame: false,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    show: false,
    x: 800, y: 20,                    // initial position (will be overridden)
    webPreferences: {
      preload: path.join(__dirname, 'icon-preload.js'),
      contextIsolation: true,
    },
  });

  iconWin.setContentProtection(true);
  iconWin.loadFile(path.join(__dirname, '../public/icon.html'));

  iconWin.on('show', () => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
  });

  iconWin.on('closed', () => {
    iconWin = null;
  });
}

app.whenReady().then(() => {
  createMainWindow();
  createIconWindow();

  // Register custom IPC handlers (only once)
  if (!ipcMain.listeners('get-screen-stream-id').length) {
    ipcMain.handle('get-screen-stream-id', async () => {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      if (!sources.length) throw new Error('No screen sources');
      return sources[0].id;
    });
  }

  if (!ipcMain.listeners('take-screenshot').length) {
    ipcMain.handle('take-screenshot', async () => {
      try {
        if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
        const image = sources[0].thumbnail.toPNG();
        if (mainWin && !mainWin.isDestroyed()) mainWin.show();
        return image.toString('base64');
      } catch (err) {
        return null;
      }
    });
  }

  if (!ipcMain.listeners('select-file').length) {
    ipcMain.handle('select-file', async (_, type) => {
      const filters = type === 'resume'
        ? [{ name: 'Docs', extensions: ['pdf', 'doc', 'docx'] }]
        : [{ name: 'Text', extensions: ['txt', 'pdf'] }];
      const result = await dialog.showOpenDialog({ properties: ['openFile'], filters });
      if (!result.canceled) return result.filePaths[0];
      return null;
    });
  }
});

// IPC listeners (no duplicate issue)
ipcMain.on('toggle-mini', () => {
  if (mainWin && !mainWin.isDestroyed() && mainWin.isVisible()) {
    mainWin.hide();

    // Position the icon window at the bottom‑right corner of the primary screen
    // const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    // const iconWidth = 80;
    // const iconHeight = 80;
    // iconWin.setPosition(width - iconWidth - 20, height - iconHeight - 20);

    if (iconWin && !iconWin.isDestroyed()) iconWin.show();
  } else {
    restoreMain();
  }
});

ipcMain.on('restore-from-mini', () => restoreMain());

ipcMain.on('app-close', () => {
  isQuitting = true;
  app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
});

function restoreMain() {
  if (iconWin && !iconWin.isDestroyed()) iconWin.hide();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.show();
    mainWin.focus();
  }
}