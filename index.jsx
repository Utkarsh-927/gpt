import React, { useState, useEffect, useRef, useCallback } from 'react';
import { RefreshCw, Send, Image as ImageIcon } from 'lucide-react';

// --- API Configuration & Constants ---
const API_KEY = ""; // This is automatically provided by the Canvas environment

// Define three distinct modes/models
const MODEL_FLASH = "gemini-2.5-flash-preview-05-20"; // Fast and capable (Chat 1)
const MODEL_PRO = "gemini-pro";                       // More powerful (Chat 2)
// Switched to Google's Imagen 3.0 model, which is authorized by the environment key
const MODEL_IMAGE = "imagen-3.0-generate-002";        // Image generation mode (Chat 3)

// Define API URLs for each service
const GEMINI_API_URL_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
// Use the predict endpoint for Imagen 3.0, which returns base64 image data
const IMAGEN_API_URL = `${GEMINI_API_URL_BASE}${MODEL_IMAGE}:predict?key=${API_KEY}`;


// In-memory store for chat histories
const chatStore = {
  1: [],
  2: [],
  3: [{ 
    id: 'warning-3',
    chat_id: 3,
    // Updated warning message for Imagen 3.0
    message: '🖼️ This chat uses **Imagen 3.0** for Image Generation. Enter a descriptive prompt like "A cat wearing a wizard hat in space".',
    sender: 'bot',
    type: 'text',
    timestamp: new Date().toISOString()
  }]
};

// --- Utility for Exponential Backoff and Fetching ---
const exponentialBackoffFetch = async (url, options, retries = 3) => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429 && i < retries - 1) {
        const delay = Math.pow(2, i) * 1000;
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP error! status: ${response.status}. Body: ${errorText}`);
      }
      return response;
    } catch (error) {
      if (i === retries - 1) {
        throw error;
      }
      const delay = Math.pow(2, i) * 1000;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
};


// Function to process user request (Text or Image)
const processRequest = async (chatId, userMessageText, modelName) => {
  const baseMessage = {
    id: 'bot-' + Date.now().toString(),
    chat_id: chatId,
    sender: 'bot',
    timestamp: new Date().toISOString(),
    type: 'text'
  };

  try {
    if (modelName === MODEL_IMAGE) {
      // --- Imagen 3.0 Image Generation Logic ---
      const url = IMAGEN_API_URL;
      
      const imagePayload = {
        instances: [{ prompt: userMessageText }],
        parameters: {
          sampleCount: 1,
          outputMimeType: 'image/png',
          config: {
            aspectRatio: "1:1" // Default to square for simplicity
          }
        }
      };

      // Set a flag to indicate the API is different and needs a different header/body structure
      const response = await exponentialBackoffFetch(url, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          // No Authorization header needed, as API_KEY is handled by environment for this model/endpoint
        },
        body: JSON.stringify(imagePayload)
      });
      
      const result = await response.json();
      
      // Imagen 3.0 returns base64 in a specific structure
      const base64Data = result.predictions?.[0]?.bytesBase64Encoded;

      if (base64Data) {
        const imageUrl = `data:image/png;base64,${base64Data}`;
        return {
          ...baseMessage,
          message: `Image generated using Imagen 3.0 for: "${userMessageText.substring(0, 50)}..."`,
          content: imageUrl,
          type: 'image',
        };
      } else {
        const errorMsg = result.error?.message || result.error?.status || 'Imagen generation failed: No image data returned.';
        throw new Error(errorMsg);
      }
      
    } else {
      // --- Gemini Text Generation Logic ---
      const url = `${GEMINI_API_URL_BASE}${modelName}:generateContent?key=${API_KEY}`;
      
      const systemPrompt = `You are a helpful, friendly, and concise assistant. Your replies should be brief, informative, and engaging, tailored to the context of the user's message. You are currently using the ${modelName} model.`;

      const payload = {
        contents: [{ parts: [{ text: userMessageText }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
      };

      const response = await exponentialBackoffFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();
      const text = result.candidates?.[0]?.content?.parts?.[0]?.text || "Sorry, I couldn't generate a text response. Please try again.";
      
      return {
        ...baseMessage,
        message: text,
        type: 'text',
      };
    }
  } catch (error) {
    console.error(`API call to ${modelName} failed:`, error);
    return {
      ...baseMessage,
      id: 'error-' + Date.now().toString(),
      message: `Error from ${modelName}: Failed to process request. (${error.message.substring(0, 100)}...)`,
      type: 'text'
    };
  }
};


// --- Message Component ---
const Message = ({ message }) => {
  const isUser = message.sender === 'user';
  const timestamp = new Date(message.timestamp).toLocaleTimeString([], { 
    hour: '2-digit', 
    minute: '2-digit' 
  });

  const isImage = message.type === 'image';
  const isError = message.message.includes('Error:');

  const messageClasses = isImage
    ? 'bg-gradient-to-br from-green-500/10 to-blue-500/10 dark:from-green-700/20 dark:to-blue-700/20 shadow-xl border border-blue-400/20 p-2'
    : (isUser 
        ? 'bg-blue-600 text-white rounded-br-none' 
        : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white rounded-tl-none');
        
  const textClasses = isUser ? 'text-blue-100 opacity-80' : 'text-gray-500 dark:text-gray-400';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4 transition-all duration-300 message-enter`}>
      <div className={`max-w-[85%] sm:max-w-xs md:max-w-md px-4 py-2 rounded-xl shadow-md transition-colors duration-200 ${messageClasses} ${isError ? 'bg-red-100 dark:bg-red-800 border-red-500' : ''}`}>
        <div className="flex items-start space-x-2">
          {!isUser && (
            <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${isImage ? 'bg-indigo-500' : 'bg-gradient-to-r from-purple-500 to-pink-500'}`}>
              {isImage ? (
                 <ImageIcon className="w-3 h-3 text-white" />
              ) : (
                <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM7 13a1 1 0 112 0 1 1 0 01-2 0zm4 0a1 1 0 112 0 1 1 0 01-2 0z" clipRule="evenodd" />
                </svg>
              )}
            </div>
          )}
          <div className="flex-1">
            {isImage ? (
              <div className="flex flex-col items-center space-y-2">
                <p className="text-sm font-semibold mb-1 text-gray-700 dark:text-gray-300 text-center">
                  {message.message}
                </p>
                {/* Image generation placeholder/loader added for better UX */}
                {!message.content ? (
                    <div className="w-64 h-64 flex items-center justify-center bg-gray-200 dark:bg-gray-600 rounded-lg animate-pulse">
                        <ImageIcon className="w-10 h-10 text-gray-400" />
                    </div>
                ) : (
                    <img 
                      src={message.content} 
                      alt="AI Generated" 
                      className="max-w-full h-auto rounded-lg shadow-xl cursor-pointer transition-all duration-300 hover:scale-[1.02] transform"
                      onClick={()=> window.open(message.content, '_blank')}
                      // Use a placeholder image on error
                      onError={(e) => {
                        e.target.onerror = null; 
                        e.target.src = 'https://placehold.co/256x256/ff0000/ffffff?text=Image+Load+Error';
                      }}
                      style={{ width: '256px', height: '256px', objectFit: 'cover' }}
                    />
                )}
              </div>
            ) : (
              <p className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${isError ? 'text-red-600 dark:text-red-200' : (isUser ? 'text-white' : 'text-gray-900 dark:text-white')}`}>
                {message.message}
              </p>
            )}
            <p className={`text-[10px] mt-1 font-medium ${textClasses}`}>
              {timestamp}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Typing Indicator Component ---
const TypingIndicator = ({ modelName }) => {
  const isImageModel = modelName === MODEL_IMAGE;
  const thinkingText = isImageModel ? 'Generating image...' : 'AI is thinking...';

  return (
    <div className="flex justify-start mb-4">
      <div className="max-w-xs lg:max-w-md px-4 py-2 rounded-xl shadow-md bg-gray-100 dark:bg-gray-700 rounded-tl-none">
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center flex-shrink-0">
             {isImageModel ? (
                 <ImageIcon className="w-3 h-3 text-white animate-pulse" />
              ) : (
                <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM7 13a1 1 0 112 0 1 1 0 01-2 0zm4 0a1 1 0 112 0 1 1 0 01-2 0z" clipRule="evenodd" />
                </svg>
              )}
          </div>
          <span className="text-sm font-medium text-gray-600 dark:text-gray-300">{thinkingText}</span>
          <div className="typing-dots flex space-x-1">
            <span className="h-2 w-2 bg-gray-500 dark:bg-gray-300 rounded-full animate-pulse-fast"></span>
            <span className="h-2 w-2 bg-gray-500 dark:bg-gray-300 rounded-full animate-pulse-fast animation-delay-200"></span>
            <span className="h-2 w-2 bg-gray-500 dark:bg-gray-300 rounded-full animate-pulse-fast animation-delay-400"></span>
          </div>
        </div>
      </div>
    </div>
  );
};


// --- ChatBox Component ---
const ChatBox = ({ chatId, title, modelName }) => {
  const [messages, setMessages] = useState(chatStore[chatId] || []);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
    chatStore[chatId] = messages;
  }, [messages, scrollToBottom, chatId]);

  const confirm = (message) => {
      console.warn(`CONFIRMATION REQUIRED: ${message}. Auto-approving for sandbox environment.`);
      try {
        if (window.confirm) {
            return window.confirm(message);
        }
      } catch (e) {
        return true;
      }
      return true;
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || isLoading) return;

    const messageText = inputMessage.trim();
    setInputMessage('');

    const userMessage = { 
      id: Date.now().toString(), 
      chat_id: chatId, 
      message: messageText, 
      sender: 'user', 
      type: 'text',
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);

    try {
      const botResponse = await processRequest(chatId, messageText, modelName);
      setMessages(prev => [...prev, botResponse]);
      
    } catch (error) {
      console.error("Sending message failed:", error);
      setMessages(prev => [...prev, {
        id: 'ui-error-' + Date.now().toString(),
        chat_id: chatId,
        message: `A critical error occurred while fetching the response. Check console for details.`,
        sender: 'bot',
        type: 'text',
        timestamp: new Date().toISOString()
      }]);
    } finally {
      setIsLoading(false);
    }
  };
  
  const clearChat = () => {
    if (confirm(`Are you sure you want to clear the history for ${title}?`)) {
      // If it's the image chat, restore the initial warning message
      const initialMessages = modelName === MODEL_IMAGE ? chatStore[3] : [];
      setMessages(initialMessages);
      chatStore[chatId] = initialMessages;
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-800 rounded-xl shadow-2xl transition-all duration-300 border border-gray-200 dark:border-gray-700">
      
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 rounded-t-xl">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white">{title}</h2>
        <button 
          onClick={clearChat}
          className="p-2 text-red-500 hover:text-red-600 dark:text-red-400 dark:hover:text-red-500 transition-colors duration-150 rounded-full hover:bg-red-50 dark:hover:bg-gray-700"
          aria-label="Clear chat history"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Message Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {messages.map((msg, index) => (
          <Message key={msg.id} message={msg} />
        ))}
        {isLoading && <TypingIndicator modelName={modelName} />}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Form */}
      <form onSubmit={sendMessage} className="p-4 border-t border-gray-200 dark:border-gray-700">
        <div className="flex space-x-3">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder={isLoading ? "Please wait..." : (modelName === MODEL_IMAGE ? "Enter your image prompt..." : "Type a message...")}
            disabled={isLoading}
            className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 disabled:opacity-70 disabled:cursor-not-allowed transition-all duration-150"
          />
          <button
            type="submit"
            disabled={!inputMessage.trim() || isLoading}
            className="px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white rounded-xl transition-colors duration-200 shadow-lg shadow-blue-500/50 flex items-center justify-center space-x-2 transform hover:scale-[1.02]"
            aria-label="Send message"
          >
            {isLoading ? (
              <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <Send className="w-5 h-5" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
};


// --- Main App Component ---
const App = () => {
  const [theme, setTheme] = useState('system');

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const updateTheme = () => {
      if (theme === 'system') {
        document.documentElement.classList.toggle('dark', mediaQuery.matches);
      } else {
        document.documentElement.classList.toggle('dark', theme === 'dark');
      }
    };

    updateTheme();
    mediaQuery.addEventListener('change', updateTheme);
    return () => mediaQuery.removeEventListener('change', updateTheme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prevTheme => prevTheme === 'light' ? 'dark' : 'light');
  };

  const IconSun = (props) => (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/></svg>
  );

  const IconMoon = (props) => (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-500 font-[Inter] p-4 sm:p-8">
      
      {/* Page Header */}
      <header className="flex justify-between items-center mb-6 sm:mb-8 max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
          Multi-Chat <span className="text-blue-600">App</span>
        </h1>
        <button
          onClick={toggleTheme}
          className="p-3 rounded-full bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 shadow-md hover:shadow-lg transition-all duration-300"
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <IconMoon className="w-6 h-6"/> : <IconSun className="w-6 h-6"/>}
        </button>
      </header>

      {/* Main Chat Grid */}
      <main className="max-w-7xl mx-auto h-[80vh] min-h-[500px]">
        <style dangerouslySetInnerHTML={{__html: `
          @keyframes pulse-fast {
            0%, 100% { opacity: 0.3; }
            50% { opacity: 1; }
          }
          .animate-pulse-fast {
            animation: pulse-fast 1s infinite;
          }
          .animation-delay-200 { animation-delay: 0.2s; }
          .animation-delay-400 { animation-delay: 0.4s; }

          /* Custom Scrollbar for messages area */
          .custom-scrollbar::-webkit-scrollbar { width: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { 
            background: #cbd5e1; 
            border-radius: 3px; 
          }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb { 
            background: #4b5563; 
          }

          /* Message entry animation */
          .message-enter {
              opacity: 0;
              transform: translateY(10px);
              animation: slideIn 0.3s ease-out forwards;
          }
          @keyframes slideIn {
              to {
                  opacity: 1;
                  transform: translateY(0);
              }
          }
        `}} />
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
          {/* Chat 1: Uses the fast Flash model */}
          <ChatBox 
            chatId={1} 
            title="Assistant Alpha (Flash Model)" 
            modelName={MODEL_FLASH} 
          />
          {/* Chat 2: Uses the powerful Pro model */}
          <ChatBox 
            chatId={2} 
            title="Aide Beta (Pro Model)" 
            modelName={MODEL_PRO} 
          />
          {/* Chat 3: Uses Google's Imagen 3.0 for Image Generation */}
          <ChatBox 
            chatId={3} 
            title="🎨 Image Generator (Imagen 3.0)" 
            modelName={MODEL_IMAGE} 
          />
        </div>
      </main>
    </div>
  );
};

export default App;


