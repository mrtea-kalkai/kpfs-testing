"use client";

import * as React from "react";
import { Input } from "./input";
import { formatCHF, parseCHF } from "@/lib/formatters";

export interface ChfInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value?: number | null;
  onChange?: (value: number) => void;
}

const ChfInput = React.forwardRef<HTMLInputElement, ChfInputProps>(
  ({ className, value, onChange, placeholder = "0", ...props }, ref) => {
    const inputRef = React.useRef<HTMLInputElement>(null);
    const isEditingRef = React.useRef(false);
    const [, forceUpdate] = React.useReducer(x => x + 1, 0);
    const localValueRef = React.useRef("");
    
    // Combine refs
    React.useImperativeHandle(ref, () => inputRef.current!);

    // Calculate external display value
    const getExternalDisplayValue = (): string => {
      if (value && value !== 0) {
        return formatCHF(value);
      }
      return "";
    };

    // Get current display value
    const getCurrentValue = (): string => {
      if (isEditingRef.current) {
        return localValueRef.current;
      }
      return getExternalDisplayValue();
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      
      // Mark as editing
      isEditingRef.current = true;
      
      // Allow empty
      if (raw === "") {
        localValueRef.current = "";
        forceUpdate();
        onChange?.(0);
        return;
      }

      // Only allow valid characters: digits, comma, dot, apostrophe, minus
      const cleaned = raw.replace(/[^0-9.,'\-]/g, '');
      
      // Update local ref immediately
      localValueRef.current = cleaned;
      forceUpdate();
      
      // Parse and notify parent
      const numericValue = parseCHF(cleaned);
      onChange?.(numericValue);
    };

    const handleFocus = () => {
      // Mark as editing immediately on focus
      isEditingRef.current = true;
      
      // Prepare local value for editing (raw number format)
      if (value && value !== 0) {
        const rawNumber = value.toString().replace('.', ',');
        localValueRef.current = rawNumber;
      } else {
        localValueRef.current = "";
      }
      forceUpdate();
    };

    const handleBlur = () => {
      isEditingRef.current = false;
      localValueRef.current = "";
      forceUpdate();
    };

    return (
      <div className="relative">
        <Input
          {...props}
          ref={inputRef}
          type="text"
          inputMode="decimal"
          value={getCurrentValue()}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={`pr-12 min-w-36 ${className || ""}`}
          style={{ minWidth: "150px" }}
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm pointer-events-none">
          CHF
        </div>
      </div>
    );
  }
);

ChfInput.displayName = "ChfInput";

export { ChfInput };
