import React, { useState } from 'react';
import { Globe, XCircle, Zap, ArrowRight } from 'lucide-react';

export default function UrlScannerInput({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder,
  disabled,
  error,
  showError = true,
  buttonLabel = "RUN FULLSEND",
  inputRef,
  containerClassName = "",
  buttonClassName = "",
  // Always-on white outline + soft glow, so the box reads as the page's main
  // input even before it is focused.
  highlight = false,
  // "lg" gives the box more height and larger text, for pages where it is
  // the main element on screen.
  size = "md",
}) {
  const lg = size === "lg";
  const [focusActive, setFocusActive] = useState(false);
  const hasValue = !!value?.trim();

  return (
    <div className={`relative ${containerClassName}`.trim()}>
      
      {/* Dynamic Glass Panel Container */}
      <div 
        className={`relative rounded-md border transition-all duration-300 ease-out ${
          focusActive 
            ? "bg-fq-raised border-fq-focus" 
            : highlight
              ? "bg-fq-raised border-fq-line-strong"
              : "bg-fq-raised border-fq-line"
        }`}
      >
        <form onSubmit={onSubmit}>
          
          {/* Input Section */}
          <div className={`flex items-center gap-4 px-5 ${lg ? "py-[2.6vh]" : "py-4"}`}>
            
            {/* Blended Globe Icon Container */}
            <div
              className={`flex-shrink-0 w-10 h-10 rounded flex items-center justify-center border transition-all duration-300 ${
                focusActive
                  ? "bg-fq-info-bg border-fq-focus"
                  : "bg-fq-raised border-fq-line"
              }`}
            >
              <Globe
                size={18}
                className={`transition-colors duration-300 ${
                  focusActive ? "text-fq-link" : "text-fq-muted"
                }`}
              />
            </div>

            {/* Main Input Text Field */}
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={onChange}
              onFocus={() => setFocusActive(true)}
              onBlur={() => setFocusActive(false)}
              placeholder={placeholder}
              disabled={disabled}
              className={`flex-1 bg-transparent text-fq-text placeholder:text-fq-disabled focus:outline-none font-medium selection:bg-fq-info-bg ${lg ? "text-[13px] md:text-[15px]" : "text-[13px] md:text-sm"}`}
            />

            {/* Clear Input Action */}
            {value && (
              <button
                type="button"
                onClick={onClear}
                className="text-fq-muted hover:text-fq-soft transition-colors flex-shrink-0 p-1 rounded-full hover:bg-fq-raised"
              >
                <XCircle size={16} />
              </button>
            )}
          </div>

          {/* Error Message Module */}
          {showError && error && (
            <div className="mx-5 mb-4 flex items-start gap-2.5 p-3.5 rounded text-[13px] text-fq-fail border border-fq-fail-line bg-fq-fail-bg transition-all duration-200">
              <XCircle size={15} className="flex-shrink-0 mt-0.5 text-fq-fail" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Row */}
          <div className={`px-5 pt-1 ${lg ? "pb-[2.6vh]" : "pb-5"}`}>
            <button
              type="submit"
              disabled={disabled || !hasValue}
              className={`
                w-full flex items-center justify-center gap-2.5 ${lg ? "py-[2.2vh]" : "py-3.5"} rounded 
                font-semibold text-[13px] uppercase tracking-[0.18em]
                transition-all duration-300 group active:scale-[0.99]
                disabled:cursor-not-allowed
                ${
                  hasValue
                    ? "bg-fq-app text-fq-text hover:brightness-110"
                    : "bg-fq-raised text-fq-muted border border-fq-line opacity-40"
                } 
                ${buttonClassName}
              `.trim()}
            >
              <Zap
                size={14}
                className={`transition-all duration-200 ${hasValue ? "text-fq-link animate-pulse" : ""}`}
              />
              
              <span>{buttonLabel}</span>
              
              <ArrowRight
                size={14}
                className="transform group-hover:translate-x-1 transition-transform duration-200 ease-out"
              />
            </button>
          </div>
          
        </form>
      </div>
    </div>
  );
}