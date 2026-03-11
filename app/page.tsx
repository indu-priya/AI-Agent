// AI-Agent/frontend/app/page.tsx
"use client"; // This component needs client-side interactivity

import { useState } from "react";
import ChatInterface from "@/components/ChatInterface";
import DemographicsForm from "@/components/DemographicsForm";

// Define the type for demographics to be consistent
interface Demographics {
  age: number | null;
  gender: string;
  weight: number | null;
  height: number | null;
}

export default function Home() {
  const [demographicsSubmitted, setDemographicsSubmitted] =
    useState<boolean>(false);
  const [demographicsData, setDemographicsData] = useState<Demographics | null>(
    null
  );

  const handleDemographicsSubmit = (data: Demographics) => {
    setDemographicsData(data);
    setDemographicsSubmitted(true);
    // You could also send this data to your backend here,
    // or store it in localStorage if you want it to persist across sessions.
    console.log("Demographics Submitted:", data);
  };

  return (
    <main className="h-screen w-full">
      {!demographicsSubmitted ? (
        <DemographicsForm onFormSubmit={handleDemographicsSubmit} />
      ) : (
        <ChatInterface demographics={demographicsData} />
      )}
    </main>
  );
}
