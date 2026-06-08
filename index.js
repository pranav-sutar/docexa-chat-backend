import express from "express";
import { WebSocketServer } from "ws";
import { gemini_api_key } from "./api.js";
import axios from "axios";
import dotenv from "dotenv";
const app = express();
const port = 8080;
const result = dotenv.config();

const server = app.listen(port, () => {
  console.log("server is listening...");
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  console.log("Client connected");

  const conversation = [];

  ws.on("message", async (data) => {
    let purpose = null;
    let value = "";
    let others = null;

    try {
      const payload = JSON.parse(data.toString());

      purpose = payload.purpose || null;
      value = payload.value?.toString().trim().toLowerCase() || "";
      others = payload.others || null;
      
    } catch {
      // Plain text message
      value = data.toString().trim().toLowerCase();
    }

    conversation.push({
      sender: "user",
      purpose,
      message: value,
      timestamp: new Date().toISOString(),
    });

    let response = {
      type: "bot_messages",
      messages: [],
      commands: [],
    };

    // =====================================================
    // PURPOSE BASED INPUTS
    // =====================================================

    if (purpose) {
      switch (purpose) {
        // y -- Purpose : Relation
        case "relation":
          switch (value) {
            case "myself":
            case "child":
            case "parents":
            case "wife":
            case "other":
              response = {
                type: "bot_messages",
                messages: [
                  "Okay 👍",
                  "Can I get mobile number for updates and appointment details?",
                  "Please enter mobile number",
                ],
                commands: ["ASK_MOBILE_NUMBER"],
              };

              break;

            default:
              response = {
                type: "bot_messages",
                messages: ["Please select a valid relation."],
                commands: [],
              };
          }

          break;

        // y -- Purpose : Mobile Number
        case "mobile_no":
          if (/^[0-9]{10}$/.test(value)) {
            response = {
              type: "bot_messages",
              messages: [
                "Thank You...",
                "We Are Finding Your Family Members...",
              ],
              commands: ["FIND_FAMILY_MEMBERS"],
              mobile_no: value,
            };
          } else {
            response = {
              type: "bot_messages",
              messages: ["Please enter a valid 10 digit mobile number."],
              commands: ["ASK_MOBILE_NUMBER"],
            };
          }

          break;

        // y -- Purpose : Selected Patient
        case "selected_patient":
          if (value == "create_patient") {
            response = {
              type: "bot_messages",
              messages: ["Okay 👍", "Creating New Patient..."],
              commands: ["ASK_MOBILE_NUMBER"],
            };
          } else {
            response = {
              type: "bot_messages",
              messages: [
                `Selected Patient: ${others?.patient_name ?? ""}`,
                "Can you tell me what problem you are facing?",
              ],
              patient_id: others?.patient_id ?? value,
              commands: ["GET_EXAMINATION_DETAILS"],
              patient_id: value,
              commands: ["GET_EXAMINATION_DETAILS"],
            };
          }
          break;

        // y -- Purpose : Get Details of Examination From User
        case "get_examination_details":
          try {
            const body = {
              model: "llama-3.3-70b-versatile",
              temperature: 0,
              messages: [
                {
                  role: "system",
                  content: `You are a medical symptom extraction assistant.

            Task:
            1. Analyze the input text and identify all symptoms mentioned by the user.
            2. Detect the duration associated with the symptoms.
            3. The input may be in any language (English, Marathi, Hindi, Hinglish, Roman Marathi, etc.).
            4. Translate all extracted symptoms into English.
            5. Convert the duration into a simple English format (e.g., "5 days", "2 weeks", "3 months").
            6. If no duration is found, return an empty string.
            7. Return ONLY valid JSON.
            8. Do not include explanations, markdown, code blocks, or additional text.

            Output Format:

            [
              {
                "symptoms": [],
                "duration": ""
              }
            ]

            Examples:

            Input: "I have cough, cold and fever from last 5 days"
            Output:
            [
              {
                "symptoms": ["cough", "cold", "fever"],
                "duration": "5 days"
              }
            ]

            Input: "mala sardi, khokla ani tap aahe gelya 5 divsapasun"
            Output:
            [
              {
                "symptoms": ["cold", "cough", "fever"],
                "duration": "5 days"
              }
            ]

            Input: "मुझे 3 दिनों से बुखार और खांसी है"
            Output:
            [
              {
                "symptoms": ["fever", "cough"],
                "duration": "3 days"
              }
            ]`,
                },
                {
                  role: "user",
                  content: `Input Text: "${value}"`,
                },
              ],
            };

            const groqResponse = await axios.post(process.env.GROK_URL, body, {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${process.env.GROK_KEY}`,
              },
            });

            const result = groqResponse.data.choices[0].message.content;

            console.log("Groq Response:", result);

            const extractedData = JSON.parse(result);

            const symptoms = extractedData?.[0]?.symptoms || [];
            const duration = extractedData?.[0]?.duration || "";

            console.log("Gemini Response:", result);
            if (duration) {
              response = {
                type: "bot_messages",
                messages: [
                  "Got it 👍",
                  `Symptoms: ${symptoms.join(", ")}`,
                  `Duration: ${duration}`,
                  "Thank you for sharing.",
                ],
                commands: ["GET_NEXT_DETAILS"],
              };
            } else {
              response = {
                type: "bot_messages",
                messages: [
                  "Got it 👍",
                  `Symptoms: ${symptoms.join(", ")}`,
                  "Since when are you experiencing these symptoms?",
                ],
                commands: ["ASK_DURATION"],
                symptoms,
              };
            }
          } catch (error) {
            console.log("Gemini Error:");
            console.log(error);

            console.log("Gemini Response Error:");
            console.log(error?.response?.data);

            response = {
              type: "bot_messages",
              messages: [
                "Sorry 😔",
                "Unable to process your symptoms right now.",
              ],
              commands: [],
            };
          }
          break;


        case "get_duration":
          try {
            const body = {
              model: "llama-3.3-70b-versatile",
              temperature: 0,
              messages: [
                {
                  role: "system",
                  content: `You are a medical duration extraction assistant.

Task:
1. Analyze the input text and identify the duration mentioned by the user.
2. The input may be in any language (English, Marathi, Hindi, Hinglish, Roman Marathi, etc.).
3. Convert the duration into a standardized English format:
   - "5 days"
   - "2 weeks"
   - "3 months"
   - "1 year"
4. Understand common duration expressions such as:
   - "from 5 days"
   - "since 5 days"
   - "5 din se"
   - "5 divsapasun"
   - "gelya 5 divsapasun"
   - "2 athavde"
   - "2 weeks"
5. If no duration is found, return an empty string.
6. Return ONLY valid JSON.
7. Do not include explanations, markdown, code blocks, or additional text.

Output Format:

{
  "duration": ""
}

Examples:

Input: "from last 5 days"
Output:
{
  "duration": "5 days"
}

Input: "gelya 5 divsapasun"
Output:
{
  "duration": "5 days"
}

Input: "मुझे 3 दिनों से"
Output:
{
  "duration": "3 days"
}

Input: "2 athavde"
Output:
{
  "duration": "2 weeks"
}

Input: "since last month"
Output:
{
  "duration": "1 month"
}

Input: "I am not sure"
Output:
{
  "duration": ""
}`,
                },
                {
                  role: "user",
                  content: `Input Text: "${value}"`,
                },
              ],
            };

            const groqResponse = await axios.post(process.env.GROK_URL, body, {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${process.env.GROK_KEY}`,
              },
            });

            const result = groqResponse.data.choices[0].message.content;

            console.log("Groq Response:", result);

            const extractedData = JSON.parse(result);

            const duration = extractedData?.duration || "";

            console.log("Gemini Response:", result);
            if (duration) {
              response = {
                type: "bot_messages",
                messages: [
                  "Got it 👍",
                  `Duration: ${duration}`,
                  "Thank you for sharing.",
                ],
                commands: ["GET_NEXT_DETAILS"],
              };
            } else {
              response = {
                type: "bot_messages",
                messages: [
                  "Got it 👍",
                  "Since when are you experiencing these symptoms?",
                ],
                commands: ["ASK_DURATION"],
                symptoms,
              };
            }
          } catch {
            response = {
              type: "bot_messages",
              messages: ["Something went wrong. Please Try Latter."],
              commands: ["SOMETHING_WRONG"],
            };
          }
          break;

        default:
          response = {
            type: "bot_messages",
            messages: ["Unknown purpose received."],
            commands: [],
          };
      }
    }

    // =====================================================
    // NORMAL CHAT MESSAGES
    // =====================================================
    else {
      switch (value) {
        case "hi":
          response = {
            type: "bot_messages",
            messages: [
              "Hello 👋",
              "I'm here to help you with your health concerns.",
              "Who is this consultation for?",
            ],
            commands: ["SHOW_RELATION_LIST"],
          };

          break;

        case "hello":
          response = {
            type: "bot_messages",
            messages: [
              "Hi 👋",
              "I'm here to help you with your health concerns.",
              "Who is this consultation for?",
            ],
            commands: ["SHOW_RELATION_LIST"],
          };

          break;

        default:
          response = {
            type: "bot_messages",
            messages: ["Sorry, I didn't understand that."],
            commands: [],
          };
      }
    }

    // =====================================================
    // SAVE BOT RESPONSE
    // =====================================================

    response.messages.forEach((msg) => {
      conversation.push({
        sender: "bot",
        message: msg,
        timestamp: new Date().toISOString(),
      });
    });

    ws.send(JSON.stringify(response));

    console.log("User:", {
      purpose,
      value,
    });

    console.log("Bot:", response);
  });
});
