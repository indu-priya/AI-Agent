// frontend/components/DemographicsForm.tsx
"use client";

import { useState, FormEvent } from "react";

// Define the type for the demographics data
interface Demographics {
  age: number | null;
  gender: string;
  weight: number | null; // Optional
  height: number | null; // Optional
}

// Define the props for the component
interface DemographicsFormProps {
  onFormSubmit: (data: Demographics) => void;
}

export default function DemographicsForm({
  onFormSubmit,
}: DemographicsFormProps) {
  const [age, setAge] = useState<string>(""); // Keep as string for input
  const [gender, setGender] = useState<string>("");
  const [weight, setWeight] = useState<string>(""); // Keep as string for input
  const [height, setHeight] = useState<string>(""); // Keep as string for input
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null); // Clear previous errors

    // Basic validation for Age and Gender
    const parsedAge = parseInt(age);
    if (isNaN(parsedAge) || parsedAge <= 0 || parsedAge > 120) {
      // Age between 1 and 120
      setError("Please enter a valid age");
      return;
    }
    if (!gender) {
      setError("Please select your gender.");
      return;
    }

    // Prepare data for submission
    const formData: Demographics = {
      age: parsedAge,
      gender: gender,
      weight: weight.trim() !== "" ? parseFloat(weight) : null,
      height: height.trim() !== "" ? parseFloat(height) : null,
    };

    onFormSubmit(formData); // Call the parent's submit handler
  };

  return (
    <div className="flex items-center justify-center h-screen bg-gray-900 text-white p-4">
      <div className="bg-gray-800 p-8 rounded-lg shadow-xl w-full max-w-md">
        <h2 className="text-3xl font-bold mb-6 text-center text-indigo-400">
          Welcome to Aura AI
        </h2>
        <p className="text-gray-300 mb-6 text-center">
          Please provide some basic information to help us assist you better.
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label
              htmlFor="age"
              className="block text-sm font-medium text-gray-300 mb-1"
            >
              Age <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              id="age"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              min="1"
              max="120"
              required
              className="w-full p-3 bg-gray-700 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g., 30"
            />
          </div>

          <div>
            <label
              htmlFor="gender"
              className="block text-sm font-medium text-gray-300 mb-1"
            >
              Gender <span className="text-red-500">*</span>
            </label>
            <select
              id="gender"
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              required
              className="w-full p-3 bg-gray-700 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 appearance-none"
            >
              <option value="" disabled>
                Select your gender
              </option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="weight"
              className="block text-sm font-medium text-gray-300 mb-1"
            >
              Weight (kg) <span className="text-gray-400">(Optional)</span>
            </label>
            <input
              type="number"
              id="weight"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              min="0"
              className="w-full p-3 bg-gray-700 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g., 70"
            />
          </div>

          <div>
            <label
              htmlFor="height"
              className="block text-sm font-medium text-gray-300 mb-1"
            >
              Height (cm) <span className="text-gray-400">(Optional)</span>
            </label>
            <input
              type="number"
              id="height"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              min="0"
              className="w-full p-3 bg-gray-700 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g., 175"
            />
          </div>

          {error && <p className="text-red-400 text-sm text-center">{error}</p>}

          <button
            type="submit"
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold p-3 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            Start Chatting
          </button>
        </form>
      </div>
    </div>
  );
}
