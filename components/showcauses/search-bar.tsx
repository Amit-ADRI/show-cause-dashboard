"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export default function SearchBar({ value, onChange, placeholder }: SearchBarProps) {
  const [local, setLocal] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => onChange(local), 300);
    return () => clearTimeout(timer);
  }, [local, onChange]);

  // Reflect external resets (e.g. "Clear Filters") without an effect.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setLocal(value);
  }

  return (
    <Input
      placeholder={placeholder ?? "Search by hospital name, ID, district, letter no. or remarks..."}
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      className="w-full sm:max-w-lg h-9"
    />
  );
}
