// AI-Agent/frontend/components/ChatInterface.tsx
"use client";

import { useState, FormEvent, useEffect, useRef } from "react";
import type React from "react";

// Define the structure of a chat message to match our backend and Gemini
interface MessagePart {
  text: string;
}

interface Message {
  role: "user" | "model";
  parts: MessagePart[];
}

// Define the type for demographics to be consistent with page.tsx
interface Demographics {
  age: number | null;
  gender: string;
  weight: number | null;
  height: number | null;
}

// Define the props for the ChatInterface component
interface ChatInterfaceProps {
  demographics: Demographics | null; // Now accepts demographics data
}

export default function ChatInterface({ demographics }: ChatInterfaceProps) {
  const [inputValue, setInputValue] = useState<string>("");
  const [chatHistory, setChatHistory] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // State for the form generator feature
  const [showFormGenerator, setShowFormGenerator] = useState<boolean>(false);
  const [formPrompt, setFormPrompt] = useState<string>("");
  const [formLink, setFormLink] = useState<string | null>(null); // To store the generated form URL
  const [formError, setFormError] = useState<string | null>(null); // To display form generation errors

  // State for form responses viewer
  const [showResponses, setShowResponses] = useState<boolean>(false);
  const [formResponses, setFormResponses] = useState<any[]>([]);
  const [responsesLoading, setResponsesLoading] = useState<boolean>(false);
  const [responsesError, setResponsesError] = useState<string | null>(null);
  const [analyzingResponse, setAnalyzingResponse] = useState<string | null>(
    null
  );
  const [currentFormId, setCurrentFormId] = useState<string | null>(null);

  // Function to detect and render links without duplication
  // Supports markdown links [label](url) and plain URLs
  const renderMessageWithLinks = (text: string) => {
    if (!text) return null;

    const nodes: Array<string | React.ReactNode> = [];
    const combinedRegex =
      /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s]+)/g;

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = combinedRegex.exec(text)) !== null) {
      const matchStart = match.index;
      const matchEnd = combinedRegex.lastIndex;

      if (matchStart > lastIndex) {
        nodes.push(text.slice(lastIndex, matchStart));
      }

      const markdownUrl = match[3];
      const markdownLabel = match[2];
      const plainUrl = match[4];

      const url = markdownUrl || plainUrl || "";
      const label = markdownLabel || url;

      nodes.push(
        <a
          key={`${matchStart}-${matchEnd}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-400 hover:text-blue-300 underline break-all inline-block max-w-full url-break"
          style={{ wordBreak: "break-all", overflowWrap: "break-word" }}
        >
          {label}
        </a>
      );

      lastIndex = matchEnd;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }

    return nodes;
  };

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop =
        chatContainerRef.current.scrollHeight;
    }
  }, [chatHistory]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || isLoading) return;

    const userMessage: Message = {
      role: "user",
      parts: [{ text: inputValue }],
    };

    setChatHistory((prev) => [...prev, userMessage]);
    setIsLoading(true);
    setInputValue("");

    try {
      const response = await fetch("http://localhost:8000/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          history: chatHistory,
          message: inputValue,
          demographics: demographics,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      const modelMessage: Message = {
        role: "model",
        parts: [{ text: data.message }],
      };

      setChatHistory((prev) => [...prev, modelMessage]);
    } catch (error) {
      console.error("Error sending message:", error);
      const errorMessage: Message = {
        role: "model",
        parts: [
          {
            text: "Sorry, I couldn't connect to the server. Please check if the backend is running and try again.",
          },
        ],
      };
      setChatHistory((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  // Function to fetch form responses
  const handleViewResponses = async () => {
    // Toggle behavior: if currently open, close and stop
    if (showResponses) {
      setShowResponses(false);
      return;
    }

    // If no current form, don't show responses
    if (!currentFormId) {
      setResponsesError("No form generated yet. Please generate a form first.");
      setShowResponses(true);
      return;
    }

    setResponsesLoading(true);
    setResponsesError(null);
    setShowResponses(true);

    try {
      const response = await fetch("http://localhost:8000/api/form_responses", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      console.log("Raw responses from API:", data.responses);
      // Filter responses to only show recent ones (from current session)
      const recentResponses = (data.responses || []).filter((resp: any) => {
        const responseTime = new Date(resp.timestamp).getTime();
        const formTime = parseInt(currentFormId);
        return responseTime >= formTime;
      });
      console.log("Filtered responses:", recentResponses);
      setFormResponses(recentResponses);
    } catch (error: any) {
      console.error("Error fetching form responses:", error);
      setResponsesError(`Failed to fetch responses: ${error.message}`);
    } finally {
      setResponsesLoading(false);
    }
  };

  // Function to analyze form response
  const handleAnalyzeResponse = async (responseId: string, answers: any) => {
    setAnalyzingResponse(responseId);
    setIsLoading(true);

    console.log("Analyzing form response with answers:", answers);

    try {
      const response = await fetch(
        "http://localhost:8000/api/analyze_form_response",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            form_responses: answers,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      // Add the analysis to chat history with full form responses
      const formResponsesText = Object.entries(answers)
        .map(([question, answer]) => `Q: ${question}\nA: ${answer}`)
        .join("\n\n");

      const analysisMessage: Message = {
        role: "model",
        parts: [
          {
            text: `**Form Response Details:**\n${formResponsesText}\n\n**Medical Analysis:**\n\n${data.analysis}`,
          },
        ],
      };
      setChatHistory((prev) => [...prev, analysisMessage]);
    } catch (error: any) {
      console.error("Error analyzing form response:", error);
      const errorMessage: Message = {
        role: "model",
        parts: [
          {
            text: `Failed to analyze form response: ${error.message}`,
          },
        ],
      };
      setChatHistory((prev) => [...prev, errorMessage]);
    } finally {
      setAnalyzingResponse(null);
      setIsLoading(false);
    }
  };

  // Function to handle Google Form generation
  const handleGenerateForm = async () => {
    if (!formPrompt.trim()) {
      setFormError("Please enter a description for the form.");
      return;
    }
    setIsLoading(true);
    setFormError(null);
    setFormLink(null); // Clear previous link

    // Clear previous form responses when generating a new form
    setFormResponses([]);
    setShowResponses(false);
    setCurrentFormId(Date.now().toString()); // Generate unique form ID

    try {
      const response = await fetch("http://localhost:8000/api/generate_form", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt: formPrompt }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.detail || `HTTP error! status: ${response.status}`
        );
      }

      const data = await response.json();
      setFormLink(data.form_url);
      setFormPrompt(""); // Clear prompt input
      setShowFormGenerator(false); // Close the input area

      // Add a message to the chat history about the generated form
      const formMessage: Message = {
        role: "model",
        parts: [
          {
            text: `I've generated a Google Form for you: ${data.form_url}`,
          },
        ],
      };
      setChatHistory((prev) => [...prev, formMessage]);
    } catch (error: any) {
      console.error("Error generating Google Form:", error);
      setFormError(`Failed to generate form: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-white">
      {/* ===== HEADER WITH VIDEO LOGO AND FORM GENERATOR BUTTON START ===== */}
      <header className="bg-gray-800 p-4 shadow-md flex items-center gap-4 relative">
        <video
          src="logo.mp4" // Ensure this path is correct for your video in the 'public' folder
          autoPlay
          loop
          muted
          playsInline
          className="w-12 h-12 rounded-full" // Adjust width, height, and style as needed
        />
        <h1 className="text-2xl font-bold">Aura AI</h1>

        {/* Dynamic Form Generator Button (Thunder Symbol) */}
        <button
          onClick={() => setShowFormGenerator((prev) => !prev)}
          className="ml-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold p-2 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
          title="Generate Dynamic Form"
          disabled={isLoading}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z"
            />
          </svg>
        </button>

        {/* View Form Responses Button */}
        <button
          onClick={handleViewResponses}
          className="ml-2 bg-green-600 hover:bg-green-700 text-white font-bold p-2 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500"
          title="View Form Responses"
          disabled={isLoading || responsesLoading}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z"
            />
          </svg>
        </button>

        {/* Form Generator Input/Modal */}
        {showFormGenerator && (
          <div className="absolute top-full right-0 mt-2 p-4 bg-gray-700 rounded-lg shadow-xl z-10 w-80">
            <h3 className="text-lg font-semibold mb-3">
              Generate a Google Form
            </h3>
            <textarea
              value={formPrompt}
              onChange={(e) => setFormPrompt(e.target.value)}
              className="w-full p-2 bg-gray-600 border border-gray-500 rounded-md mb-3 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              placeholder="e.g., 'Patient experiencing chest pain and shortness of breath' or 'Child with fever and rash symptoms'"
              rows={3}
            ></textarea>
            {formError && (
              <p className="text-red-400 text-sm mb-3">{formError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setShowFormGenerator(false);
                  setFormPrompt(""); // Clear prompt on cancel
                  setFormError(null); // Clear error on cancel
                }}
                className="px-4 py-2 bg-gray-500 hover:bg-gray-600 rounded-md text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleGenerateForm}
                disabled={isLoading || !formPrompt.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-900 rounded-md text-white transition-colors"
              >
                {isLoading ? "Generating..." : "Generate Form"}
              </button>
            </div>
          </div>
        )}

        {/* Form Responses Viewer Modal */}
        {showResponses && (
          <div className="absolute top-full right-0 mt-2 p-4 bg-gray-700 rounded-lg shadow-xl z-10 w-96 max-h-96 overflow-y-auto">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-semibold">Form Responses</h3>
              <button
                onClick={() => setShowResponses(false)}
                className="text-gray-400 hover:text-white"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-5 h-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {responsesLoading ? (
              <div className="flex items-center justify-center py-4">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
                <span className="ml-2">Loading responses...</span>
              </div>
            ) : responsesError ? (
              <p className="text-red-400 text-sm">{responsesError}</p>
            ) : formResponses.length === 0 ? (
              <p className="text-gray-400 text-sm">No responses found.</p>
            ) : (
              <div className="space-y-3">
                {formResponses.map((response, index) => {
                  console.log("Rendering response:", response);
                  return (
                    <div key={index} className="bg-gray-600 p-3 rounded-lg">
                      <div className="text-sm text-gray-300 mb-2">
                        Response #{index + 1} -{" "}
                        {new Date(response.timestamp).toLocaleString()}
                      </div>
                      <div className="space-y-1">
                        {response.answers &&
                          Object.entries(response.answers).map(
                            ([question, answer]) => (
                              <div key={question} className="text-xs">
                                <span className="font-medium text-gray-300">
                                  {question}:
                                </span>
                                <span className="ml-2 text-white">
                                  {String(answer)}
                                </span>
                              </div>
                            )
                          )}
                      </div>

                      {/* Analyze Response Button */}
                      <div className="mt-3 pt-2 border-t border-gray-500">
                        <button
                          onClick={() => {
                            console.log(
                              "Analyze button clicked for response:",
                              response
                            );
                            handleAnalyzeResponse(
                              response.response_id,
                              response.answers
                            );
                          }}
                          disabled={
                            analyzingResponse === response.response_id ||
                            isLoading
                          }
                          className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-900 text-white text-xs font-medium py-2 px-3 rounded-md transition-colors flex items-center justify-center gap-2"
                        >
                          {analyzingResponse === response.response_id ? (
                            <>
                              <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-white"></div>
                              Analyzing...
                            </>
                          ) : (
                            <>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth={1.5}
                                stroke="currentColor"
                                className="w-4 h-4"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
                                />
                              </svg>
                              Analyze Response
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </header>
      {/* ===== HEADER WITH VIDEO LOGO AND FORM GENERATOR BUTTON END ===== */}

      <div
        ref={chatContainerRef}
        className="flex-1 overflow-y-auto p-6 space-y-4 chat-container"
      >
        {/* Initial welcome message, now potentially personalized with demographics */}
        <div className="flex items-start gap-3">
          <div className="bg-indigo-600 p-2 rounded-full">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15"
              />
            </svg>
          </div>
          <div className="bg-gray-700 p-3 rounded-lg max-w-lg">
            <p>
              Hello! I'm Aura.{" "}
              {demographics?.gender && demographics?.age
                ? `As a ${demographics.age}-year-old ${demographics.gender}, `
                : ""}
              tell me what's bothering you today.
            </p>
          </div>
        </div>

        {chatHistory.map((message, index) => (
          <div
            key={index}
            className={`flex items-start gap-3 ${
              message.role === "user" ? "justify-end" : ""
            }`}
          >
            {message.role === "model" && (
              <div className="bg-indigo-600 p-2 rounded-full">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-6 h-6"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15"
                  />
                </svg>
              </div>
            )}
            <div
              className={`${
                message.role === "user" ? "bg-blue-600" : "bg-gray-700"
              } p-3 rounded-lg max-w-lg whitespace-pre-wrap break-words overflow-hidden`}
              style={{ wordBreak: "break-word", overflowWrap: "break-word" }}
            >
              <div
                className="break-all"
                style={{ wordBreak: "break-all", overflowWrap: "break-word" }}
              >
                {renderMessageWithLinks(message.parts[0].text)}
              </div>
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex items-start gap-3">
            <div className="bg-indigo-600 p-2 rounded-full">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-6 h-6"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15"
                />
              </svg>
            </div>
            <div className="bg-gray-700 p-3 rounded-lg max-w-lg">
              <div className="flex items-center space-x-1">
                <span className="w-2 h-2 bg-white rounded-full animate-pulse [animation-delay:-0.3s]"></span>
                <span className="w-2 h-2 bg-white rounded-full animate-pulse [animation-delay:-0.15s]"></span>
                <span className="w-2 h-2 bg-white rounded-full animate-pulse"></span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 bg-gray-800 border-t border-gray-700">
        <form onSubmit={handleSubmit} className="flex items-center gap-4">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            className="flex-1 p-3 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="Describe your symptoms..."
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-900 disabled:cursor-not-allowed text-white font-bold p-3 rounded-lg transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5"
              />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
