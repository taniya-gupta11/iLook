import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import logo from "./assets/ilookLogo.png";
import AuthModal from "./components/AuthModal";
import ReactMarkdown from "react-markdown";
const API_BASE_URL = "http://localhost:8000";

export default function App() {
  const [jd, setJd] = useState("");
  const [resumeData, setResumeData] = useState(null);
  const [resumeFilePath, setResumeFilePath] = useState(null);
  const [showResumeInfo, setShowResumeInfo] = useState(false);
  const [messages, setMessages] = useState([]);
  const [showJDPopup, setShowJDPopup] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const popupRef = useRef(null);
  const messagesEndRef = useRef(null);
  const [isShort, setIsShort] = useState(true);
  const modeRef = useRef(isShort ? "short" : "normal");
  const [isRestarting, setIsRestarting] = useState(false);

  // Authentication
  const [userEmail, setUserEmail] = useState("");
  const [showAuthModal, setShowAuthModal] = useState(!userEmail);

  const [showTextPopup, setShowTextPopup] = useState(false);
  const [textInput, setTextInput] = useState("");

  // Voice states
  const [isRecording, setIsRecording] = useState(false);
  const [isListeningStarted, setIsListeningStarted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [voiceWs, setVoiceWs] = useState(null);
  const [streamingAnswer, setStreamingAnswer] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const streamingAnswerRef = useRef("");
  const lastProcessedQuestionRef = useRef("");
  const isAnsweringRef = useRef(false);
const isRecordingRef = useRef(false);
const isConnectingRef = useRef(false);
const isStartingRef = useRef(false);
  let audioContext = null;
  let mediaStream = null;
  let sourceNode = null;
  let workletNode = null;

useEffect(() => {
  modeRef.current = isShort ? "short" : "normal";
}, [isShort]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingAnswer]);

  const audioWorkletCode = `
    class PCMProcessor extends AudioWorkletProcessor {
      process(inputs, outputs, parameters) {
        const input = inputs[0];
        if (input && input[0]) {
          const float32Data = input[0];
          const int16Data = new Int16Array(float32Data.length);
          for (let i = 0; i < float32Data.length; i++) {
            int16Data[i] = Math.max(-32768, Math.min(32767, Math.floor(float32Data[i] * 32768)));
          }
          this.port.postMessage(int16Data.buffer);
        }
        return true;
      }
    }
    registerProcessor('pcm-processor', PCMProcessor);
  `;

  const createWorkletNodeWithRetry = async (
    context,
    name,
    retries = 3,
    delay = 100,
  ) => {
    for (let i = 0; i < retries; i++) {
      try {
        return new AudioWorkletNode(context, name);
      } catch (err) {
        if (i === retries - 1) throw err;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  };


  const setRecording = (val) => {
  setIsRecording(val);
  isRecordingRef.current = val;
};
const setConnecting = (val) => {
  setIsConnecting(val);
  isConnectingRef.current = val;
};
const setStarting = (val) => {
  setIsStarting(val);
  isStartingRef.current = val;
};

  const handleToggle = async () => {
  const newIsShort = !isShort;
  const newMode = newIsShort ? "short" : "normal";
  
  setIsShort(newIsShort);
  modeRef.current = newMode;
  
  if (isListeningStarted) {
    if (isRestarting) return;
    setIsRestarting(true);
    
    // Store current WebSocket reference before stopping
    const oldWs = voiceWs;
    
    // Stop capture (this will close the WebSocket and set voiceWs to null)
    stopSystemAudioCapture();
    
    // Wait for the old WebSocket to close if it exists
    if (oldWs && oldWs.readyState !== WebSocket.CLOSED) {
      await new Promise(resolve => {
        oldWs.addEventListener('close', resolve, { once: true });
        setTimeout(resolve, 1000);
      });
    }
    
    // Additional delay for cleanup
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Start new capture – it will use modeRef.current
    await startSystemAudioCapture();
    setIsRestarting(false);
  }
};

  const handleLogin = (email) => {
    setUserEmail(email);
    localStorage.setItem("user_email", email);
    setShowAuthModal(false);
  };

  // Text input – always non‑streaming (single answer)
  const handleTextSubmit = async () => {
    if (!textInput.trim()) return;
    const question = textInput.trim();
    setTextInput("");
    setShowTextPopup(false);
    setIsLoading(true);
    setMessages((prev) => [
      ...prev,
      { type: "user", text: question, id: Date.now() },
    ]);

    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: question,
          email: userEmail,
          mode: isShort ? "short" : "normal",
        }),
      });
      const data = await response.json();
      setMessages((prev) => [
        ...prev,
        { type: "bot", text: data.reply, id: Date.now() },
      ]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        { type: "bot", text: `❌ Error: ${err.message}`, id: Date.now() },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  // Voice capture – always uses /ws/voice endpoint
  const startSystemAudioCapture = async () => {
    if (!userEmail) {
      setMessages((prev) => [
        ...prev,
        { type: "bot", text: "Please log in first.", id: Date.now() },
      ]);
      return;
    }
    if (isRecordingRef.current || isConnectingRef.current || isStartingRef.current) return;
    setIsStarting(true);
    setIsConnecting(true);
    try {
      await window.api.enableLoopbackAudio();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      const videoTracks = stream.getVideoTracks();
      videoTracks.forEach((track) => {
        track.stop();
        stream.removeTrack(track);
      });
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack)
        throw new Error(
          'No audio track captured. Did you check "Share audio"?',
        );
      console.log("Audio track captured:", audioTrack.getSettings());

      // Always use /ws/voice (short answers)
      const ws = new WebSocket(`ws://localhost:8000/ws/voice`);
      setVoiceWs(ws);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            email: userEmail,
            mode: modeRef.current
          }),
        );
        setIsConnecting(false);
        setIsRecording(true);
        setIsListeningStarted(true);
        setIsStarting(false);
      };
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "transcription") {
          const question = data.text.trim();
          if (question && question !== lastProcessedQuestionRef.current) {
            lastProcessedQuestionRef.current = question;
            setMessages((prev) => [
              ...prev,
              { type: "user", text: question, id: Date.now() },
            ]);
            setStreamingAnswer("");
            streamingAnswerRef.current = "";
            isAnsweringRef.current = false;
          }
        } else if (data.type === "answer_token") {
          streamingAnswerRef.current += data.token;
          setStreamingAnswer((prev) => prev + data.token);
        } else if (data.type === "answer_end") {
          if (isAnsweringRef.current) return;
          isAnsweringRef.current = true;
          const finalAnswer = streamingAnswerRef.current;
          if (finalAnswer) {
            setMessages((prev) => [
              ...prev,
              { type: "bot", text: finalAnswer, id: Date.now() },
            ]);
            setStreamingAnswer("");
            streamingAnswerRef.current = "";
          }
          setTimeout(() => {
            isAnsweringRef.current = false;
          }, 100);
        } else if (data.type === "error") {
          setMessages((prev) => [
            ...prev,
            { type: "bot", text: `❌ Error: ${data.message}`, id: Date.now() },
          ]);
        }
      };
      ws.onerror = () => {
        setMessages((prev) => [
          ...prev,
          {
            type: "bot",
            text: "❌ WebSocket error. Reconnecting...",
            id: Date.now(),
          },
        ]);
        stopSystemAudioCapture();
        setIsStarting(false);
      };
      ws.onclose = () => {
        if (isListeningStarted) {
          setMessages((prev) => [
            ...prev,
            {
              type: "bot",
              text: "⚠️ Connection closed. Reconnecting...",
              id: Date.now(),
            },
          ]);
          setTimeout(() => startSystemAudioCapture(), 3000);
        }
        setIsRecording(false);
        setIsConnecting(false);
      };

      audioContext = new AudioContext({ sampleRate: 16000 });
      sourceNode = audioContext.createMediaStreamSource(stream);
      const blob = new Blob([audioWorkletCode], {
        type: "application/javascript",
      });
      const workletUrl = URL.createObjectURL(blob);
      await audioContext.audioWorklet.addModule(workletUrl);
      URL.revokeObjectURL(workletUrl);
      workletNode = await createWorkletNodeWithRetry(
        audioContext,
        "pcm-processor",
        3,
        100,
      );
      workletNode.port.onmessage = (event) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(event.data);
      };
      sourceNode.connect(workletNode);
      workletNode.connect(audioContext.destination);
      await audioContext.resume();
      mediaStream = stream;
    } catch (err) {
      console.error("Capture error:", err);
      let errorMessage = "❌ Failed to capture system audio. ";
      if (err.name === "NotAllowedError")
        errorMessage += "Permission denied or you cancelled the picker.";
      else if (err.name === "NotFoundError")
        errorMessage += 'No audio source found. Did you check "Share audio"?';
      else errorMessage += err.message;
      setMessages((prev) => [
        ...prev,
        { type: "bot", text: errorMessage, id: Date.now() },
      ]);
      setIsConnecting(false);
      setIsStarting(false);
      try {
        await window.api.disableLoopbackAudio();
      } catch (e) {}
    }
  };

  const stopSystemAudioCapture = () => {
    if (workletNode) workletNode.disconnect();
    if (sourceNode) sourceNode.disconnect();
    if (audioContext) audioContext.close();
    if (mediaStream) mediaStream.getTracks().forEach((track) => track.stop());
    if (voiceWs && voiceWs.readyState === WebSocket.OPEN) voiceWs.close();
    setVoiceWs(null); // important: clear the WebSocket reference
    setIsRecording(false);
    setIsConnecting(false);
    setStreamingAnswer("");
    streamingAnswerRef.current = "";
    isAnsweringRef.current = false;
  };

  // Silent uploads
  const handleSendJD = async () => {
    if (!userEmail) return alert("Please log in first");
    if (!jd.trim()) return alert("Enter a job description");
    setIsLoading(true);
    try {
      await fetch(`${API_BASE_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: jd, email: userEmail }),
      });
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
      setShowJDPopup(false);
    }
  };

  const handleResume = async () => {
    if (!userEmail) return alert("Please log in first");
    const filePath = await window.api?.selectFile("resume");
    if (!filePath) return;
    setIsLoading(true);
    try {
      const response = await fetch(filePath);
      const blob = await response.blob();
      const formData = new FormData();
      formData.append("file", blob, filePath.split(/[\\/]/).pop());
      formData.append("email", userEmail);
      const uploadRes = await fetch(`${API_BASE_URL}/upload-resume`, {
        method: "POST",
        body: formData,
      });
      const data = await uploadRes.json();
      if (data.success) {
        setResumeData(data.data);
        if (data.data && data.data.file_path)
          setResumeFilePath(data.data.file_path);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleScreenshot = async () => {
    if (!userEmail) return alert("Please log in first");
    setIsLoading(true);
    try {
      const imgBase64 = await window.api?.takeScreenshot();
      if (!imgBase64) throw new Error("Screenshot failed");
      const screenshotData = `data:image/png;base64,${imgBase64}`;
      setMessages((prev) => [
        ...prev,
        { type: "image", image: screenshotData, id: Date.now() },
      ]);
      const blob = await fetch(screenshotData).then((r) => r.blob());
      const formData = new FormData();
      formData.append("file", blob, "screenshot.png");
      formData.append("email", userEmail);
      const res = await fetch(`${API_BASE_URL}/screenshot-chat`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.success && data.ai_reply) {
        setMessages((prev) => [
          ...prev,
          {
            type: "bot",
            text: `📸 **Screenshot Analysis:**\n${data.ai_reply}`,
            id: Date.now(),
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          type: "bot",
          text: `❌ Screenshot error: ${err.message}`,
          id: Date.now(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleMini = () => window.api?.toggleMini();
  const getResumePublicUrl = () => {
    if (!resumeFilePath) return null;
    const filename = resumeFilePath.split(/[\\/]/).pop();
    return `${API_BASE_URL}/uploads/resumes/${filename}`;
  };
  const isPdf = resumeFilePath?.toLowerCase().endsWith(".pdf");

  // const handleLogout = () => {
  //   localStorage.removeItem("user_email");
  //   setUserEmail("");
  //   setShowAuthModal(true);
  //   stopSystemAudioCapture();
  //   setMessages([]);
  // };

  return (
    <div className="h-screen flex flex-col px-2 pb-2 pt-0 bg-[#222224]/50">
      {/* Header */}
      <div
        className="flex justify-between items-center py-0 px-2 rounded-xl"
        style={{ WebkitAppRegion: "drag", userSelect: "none" }}
      >
        <div className="flex items-center gap-3">
          <img
            src={logo}
            alt="Logo"
            className="h-14 w-auto pt-1 object-contain"
            style={{ WebkitAppRegion: "no-drag" }}
          />
          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full ${isRecording ? "bg-green-500 animate-pulse" : isConnecting ? "bg-yellow-500" : "bg-red-500"}`}
            />
            <span className="text-xs text-gray-400">
              {isRecording
                ? "🎙️ Listening..."
                : isConnecting
                  ? "Connecting..."
                  : isListeningStarted
                    ? "Idle"
                    : "Not started"}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Logout button */}
          {/* {userEmail && (
            <button onClick={handleLogout} className="w-8 h-8 bg-gray-500/30 rounded text-white hover:bg-gray-500/50" style={{ WebkitAppRegion: "no-drag" }}>Logout</button>
          )} */}
          <div className="flex items-center gap-2 bg-gray-700/50 rounded-full px-3 py-1">
            <span className="text-xs text-gray-300">Short</span>
            <button
              onClick={handleToggle}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${!isShort ? "bg-blue-500" : "bg-gray-500"}`}
              style={{ WebkitAppRegion: "no-drag" }}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${!isShort ? "translate-x-4" : "translate-x-1"}`}
              />
            </button>
            <span className="text-xs text-gray-300">Normal</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={toggleMini}
              style={{ WebkitAppRegion: "no-drag" }}
              className="w-8 h-8 bg-blue-500/30 rounded text-white hover:bg-blue-500/50"
            >
              —
            </button>
            <button
              onClick={() => window.api.closeApp()}
              style={{ WebkitAppRegion: "no-drag" }}
              className="w-8 h-8 bg-red-500/40 rounded text-white hover:bg-red-500/60"
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 mt-3 overflow-y-auto space-y-3 backdrop-blur-md p-3 rounded-xl shadow">
        {messages.map((msg, i) => (
          <div key={msg.id || i}>
            {msg.type === "image" ? (
              <div className="bg-gray-100/50 p-2 rounded-xl shadow max-w-[80%]">
                <img
                  src={msg.image}
                  className="rounded-lg max-w-full max-h-64 object-contain"
                  alt="Screenshot"
                />
                <div className="text-xs text-gray-500 mt-1">📸 Screenshot</div>
              </div>
            ) : (
              <div
                className={`p-3 rounded-xl max-w-[80%] ${msg.type === "user" ? "bg-blue-500/50 text-white ml-auto" : "bg-white/50 text-gray-800 shadow"}`}
              >
                {msg.type === "user" ? (
                  <div className="whitespace-pre-wrap">{msg.text}</div>
                ) : (
                  <ReactMarkdown>{msg.text}</ReactMarkdown>
                )}
              </div>
            )}
          </div>
        ))}
        {streamingAnswer && (
          <div className="bg-white text-gray-800 shadow p-3 rounded-xl max-w-[80%]">
            {streamingAnswer}
            <span className="inline-block w-1.5 h-4 ml-1 bg-gray-400 animate-pulse">
              {" "}
            </span>
          </div>
        )}
        {!isListeningStarted && !isRecording && !isStarting && (
          <div className="flex justify-center items-center h-full">
            <button
              onClick={startSystemAudioCapture}
              className="px-6 py-3 bg-green-600 text-white rounded-xl shadow-lg hover:bg-green-500 transition text-lg font-semibold"
            >
              🎤 Start Listening
            </button>
          </div>
        )}
        {isStarting && (
          <div className="flex justify-center items-center h-full">
            <div className="text-white text-lg">
              Starting audio capture... please allow screen sharing.
            </div>
          </div>
        )}
        {isRecording && !streamingAnswer && messages.length === 0 && (
          <div className="bg-gray-200 text-gray-600 p-3 rounded-xl max-w-[80%] italic">
            🎙️ Ready – system audio will be transcribed...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Buttons */}
      <div className="flex items-center gap-2 mt-3">
        <button
          onClick={() => setShowJDPopup(true)}
          className="flex-1 px-3 py-2 text-sm font-semibold bg-blue-500/50 text-white/50 rounded-lg shadow hover:bg-blue-600/50 disabled:opacity-50"
          disabled={isLoading}
        >
          Upload JD
        </button>
        <button
          onClick={handleResume}
          className="flex-1 px-3 py-2 text-sm font-semibold bg-blue-500/50 text-white/50 rounded-lg shadow hover:bg-blue-600/50 disabled:opacity-50"
          disabled={isLoading}
        >
          📄 Resume
        </button>
        <button
          onClick={() => setShowResumeInfo(!showResumeInfo)}
          className={`w-8 h-8 rounded-full ${resumeFilePath ? "bg-green-400/50" : "bg-gray-100/50"} text-gray-800 flex items-center justify-center text-xs font-bold shadow`}
        >
          i
        </button>
        <button
          onClick={handleScreenshot}
          className="flex-1 px-3 py-2 text-sm font-semibold bg-purple-500/50 text-white/50 rounded-lg shadow hover:bg-purple-600/50 disabled:opacity-50"
          disabled={isLoading}
        >
          📸 Screenshot
        </button>
        <button
          onClick={() => setShowTextPopup(true)}
          className="flex-1 px-3 py-2 text-sm font-semibold bg-amber-500/50 text-white/50 rounded-lg shadow hover:bg-amber-600/50 disabled:opacity-50"
          disabled={isLoading}
        >
          💬 Text
        </button>
      </div>

      {/* Popups (unchanged) */}
      <AnimatePresence>
        {showJDPopup && (
          <motion.div
            className="fixed inset-0 flex items-center justify-center bg-black/30 z-50"
            style={{ WebkitAppRegion: "no-drag", pointerEvents: "auto" }}
          >
            <motion.div
              className="w-[90%] max-w-[600px] bg-blue-500/10 backdrop-blur-xl p-4 rounded-2xl shadow-2xl"
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-white font-semibold">Job Description</h3>
                <button
                  onClick={() => setShowJDPopup(false)}
                  className="text-white"
                >
                  ✕
                </button>
              </div>
              <textarea
                value={jd}
                onChange={(e) => setJd(e.target.value)}
                placeholder="Paste job description..."
                rows={4}
                className="w-full p-3 rounded-xl border outline-none text-sm text-gray-300"
              />
              <button
                onClick={handleSendJD}
                disabled={isLoading || !jd.trim()}
                className="mt-2 w-full py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:bg-gray-400"
              >
                Upload
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showTextPopup && (
          <motion.div
            className="fixed inset-0 flex items-center justify-center bg-black/30 z-50"
            style={{ WebkitAppRegion: "no-drag", pointerEvents: "auto" }}
          >
            <motion.div
              className="w-[90%] max-w-[600px] bg-gray-800/90 backdrop-blur-md p-4 rounded-2xl shadow-2xl border border-gray-700"
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-white font-semibold">Type your question</h3>
                <button
                  onClick={() => setShowTextPopup(false)}
                  className="text-gray-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <textarea
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Ask anything about your resume, job description, or career..."
                rows={4}
                className="w-full p-3 rounded-xl border border-gray-600 bg-gray-700 text-white outline-none text-sm focus:border-blue-500"
                onKeyPress={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleTextSubmit();
                  }
                }}
              />
              <div className="flex justify-end gap-2 mt-3">
                <button
                  onClick={() => setShowTextPopup(false)}
                  className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500"
                >
                  Cancel
                </button>
                <button
                  onClick={handleTextSubmit}
                  disabled={!textInput.trim()}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-50"
                >
                  Send
                </button>
              </div>
              <div className="text-xs text-gray-400 mt-2 text-center">
                Press Enter to send, Shift+Enter for new line
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showResumeInfo && (
          <motion.div
            className="fixed top-1/2 left-[70%] transform -translate-x-[1%] -translate-y-1/2 w-[90%] max-w-[200px] h-[80%] max-h-[300px] bg-white rounded-2xl shadow-2xl border overflow-hidden flex flex-col z-50"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="p-3 flex justify-between items-center border-b bg-gray-50 shrink-0">
              <p className="text-sm font-semibold">Uploaded Resume</p>
              <button
                onClick={() => setShowResumeInfo(false)}
                className="text-gray-600 hover:text-gray-900 text-xl leading-none"
              >
                &times;
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-gray-100">
              {resumeFilePath ? (
                isPdf ? (
                  <iframe
                    src={getResumePublicUrl()}
                    className="w-full h-full"
                    title="Resume Preview"
                  />
                ) : (
                  <div className="p-4 text-center">
                    <p className="text-gray-600 mb-2">
                      Preview not available for this file type.
                    </p>
                    <a
                      href={getResumePublicUrl()}
                      download
                      className="text-blue-500 underline hover:text-blue-700"
                    >
                      Download resume
                    </a>
                  </div>
                )
              ) : (
                <div className="flex items-center justify-center h-full text-gray-500">
                  No resume uploaded yet.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showAuthModal && <AuthModal onLogin={handleLogin} />}
    </div>
  );
}
