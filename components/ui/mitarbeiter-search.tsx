"use client";

import React, { useState, useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Search, X } from "lucide-react";
import { MitarbeiterDTO } from "@/lib/types";
import { Button } from "@/components/ui/button";

interface MitarbeiterSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
}

export function MitarbeiterSearch({
  value,
  onChange,
  placeholder = "Suche Mitarbeiter...",
  id,
}: MitarbeiterSearchProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [filteredMitarbeiter, setFilteredMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load mitarbeiter from API
  useEffect(() => {
    const loadMitarbeiter = async () => {
      setIsLoading(true);
      try {
        const response = await fetch("/api/mitarbeiter");
        if (response.ok) {
          const data = await response.json();
          setMitarbeiter(data);
        }
      } catch (error) {
        console.error("Error loading mitarbeiter:", error);
      } finally {
        setIsLoading(false);
      }
    };

    loadMitarbeiter();
  }, []);

  // Filter mitarbeiter based on search query
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredMitarbeiter([]);
      return;
    }

    const query = searchQuery.toLowerCase();
    const filtered = mitarbeiter
      .filter((m) => {
        // Only show active employees
        if (!m.is_active) return false;
        
        const personalNumber = m.personal_number?.toLowerCase() || "";
        const firstName = m.first_name?.toLowerCase() || "";
        const lastName = m.last_name?.toLowerCase() || "";
        const fullName = `${firstName} ${lastName}`.toLowerCase();
        const reverseName = `${lastName} ${firstName}`.toLowerCase();

        return (
          personalNumber.includes(query) ||
          firstName.includes(query) ||
          lastName.includes(query) ||
          fullName.includes(query) ||
          reverseName.includes(query)
        );
      })
      .slice(0, 10); // Limit to 10 results

    setFilteredMitarbeiter(filtered);
  }, [searchQuery, mitarbeiter]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (m: MitarbeiterDTO) => {
    const fullName = `${m.first_name} ${m.last_name}`;
    setSearchQuery(""); // Clear search query first
    setShowDropdown(false);
    onChange(fullName); // Then update the value
  };

  const handleClear = () => {
    setSearchQuery("");
    onChange("");
    setShowDropdown(false);
    inputRef.current?.focus();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    
    // If user clears the field
    if (!newValue) {
      setSearchQuery("");
      onChange("");
      setShowDropdown(false);
      return;
    }
    
    // If there was a selected value and user starts typing, clear it
    if (value) {
      onChange("");
    }
    
    // Update search query for filtering
    setSearchQuery(newValue);
    setShowDropdown(true);
  };

  const handleInputBlur = () => {
    // Delay to allow click on dropdown item to register first
    setTimeout(() => {
      // If user typed something but didn't select from dropdown, use the typed value
      if (searchQuery && !value) {
        onChange(searchQuery);
      }
      setShowDropdown(false);
    }, 300);
  };

  const handleInputFocus = () => {
    // Show dropdown if there's a search query or if field is empty (to start searching)
    if (searchQuery || !value) {
      setShowDropdown(true);
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
        <Input
          ref={inputRef}
          id={id}
          type="text"
          value={value || searchQuery}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          placeholder={placeholder}
          className="pl-10 pr-10"
        />
        {(value || searchQuery) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onMouseDown={(e) => {
              e.preventDefault(); // Prevent blur
              handleClear();
            }}
            className="absolute right-1 top-1/2 transform -translate-y-1/2 h-7 w-7 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Dropdown */}
      {showDropdown && searchQuery && (
        <div
          ref={dropdownRef}
          className="absolute z-50 w-full mt-1 bg-white border rounded-md shadow-lg max-h-60 overflow-y-auto"
        >
          {isLoading ? (
            <div className="p-4 text-center text-gray-500 text-sm">
              Laden...
            </div>
          ) : filteredMitarbeiter.length > 0 ? (
            <div className="py-1">
              {filteredMitarbeiter.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault(); // Prevent blur event
                    handleSelect(m);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none cursor-pointer"
                >
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="font-medium text-sm">
                        {m.first_name} {m.last_name}
                      </div>
                      <div className="text-xs text-gray-500">
                        {m.personal_number}
                        {m.email && ` • ${m.email}`}
                      </div>
                    </div>
                    {m.anstellung && (
                      <div className="text-xs text-gray-400 capitalize">
                        {m.anstellung}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-4 text-center text-gray-500 text-sm">
              Keine Mitarbeiter gefunden
            </div>
          )}
        </div>
      )}
    </div>
  );
}
