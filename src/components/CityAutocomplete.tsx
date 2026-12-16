"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { CityMetadata, searchFrenchCommunes } from "@/lib/cities";

interface CityAutocompleteProps {
  onSelectCity: (city: CityMetadata) => void;
  placeholder?: string;
  compact?: boolean;
  initialValue?: string;
  keepValueOnSelect?: boolean;
  className?: string;
}

export default function CityAutocomplete({
  onSelectCity,
  placeholder = "Rechercher une ville de France...",
  compact = false,
  initialValue = "",
  keepValueOnSelect = false,
  className = ""
}: CityAutocompleteProps) {
  const [query, setQuery] = useState<string>(initialValue);
  const [suggestions, setSuggestions] = useState<CityMetadata[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const [hasSearched, setHasSearched] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipNextFetchRef = useRef<boolean>(false);

  useEffect(() => {
    if (keepValueOnSelect && initialValue && initialValue !== query) {
      skipNextFetchRef.current = true;
      setQuery(initialValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValue, keepValueOnSelect]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      setHasSearched(false);
      setHighlightedIdx(-1);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchFrenchCommunes(trimmed, 6, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(results);
          setHasSearched(true);
          setIsOpen(true);
          setHighlightedIdx(results.length > 0 ? 0 : -1);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setHasSearched(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function commitSelection(city: CityMetadata) {
    skipNextFetchRef.current = true;
    onSelectCity(city);
    if (keepValueOnSelect) {
      setQuery(city.name);
    } else {
      setQuery("");
    }
    setSuggestions([]);
    setIsOpen(false);
    setHasSearched(false);
    setHighlightedIdx(-1);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = suggestions[highlightedIdx >= 0 ? highlightedIdx : 0];
      if (target) {
        commitSelection(target);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search
          className={`absolute left-2.5 text-slate-400 dark:text-slate-500 pointer-events-none ${
            compact ? "w-3 h-3" : "w-3.5 h-3.5"
          }`}
        />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length >= 2) {
              setIsOpen(true);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0 || hasSearched) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-colors ${
            compact ? "pl-7 pr-7 py-1.5 text-[12px]" : "pl-8 pr-8 py-2 text-xs"
          }`}
        />
        {isLoading ? (
          <div className="absolute right-2.5 w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        ) : query.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSuggestions([]);
              setIsOpen(false);
              setHasSearched(false);
            }}
            aria-label="Effacer la recherche de ville"
            className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        ) : null}
      </div>

      {isOpen && query.trim().length >= 2 && (
        <div className="absolute z-50 left-0 right-0 mt-1 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-700/90 shadow-lg shadow-slate-900/10 dark:shadow-black/50 overflow-hidden">
          {isLoading && suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>Recherche des communes...</span>
            </div>
          ) : suggestions.length === 0 && hasSearched ? (
            <div className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              Aucune ville trouvée pour « {query.trim()} »
            </div>
          ) : (
            <ul className="py-1 max-h-52 overflow-y-auto">
              {suggestions.map((city, idx) => (
                <li key={city.insee}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitSelection(city);
                    }}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      idx === highlightedIdx
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                        : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400 shrink-0" />
                      <span className="truncate font-medium">{city.name}</span>
                    </span>
                    <span className="tabular-nums text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                      {city.postalCode || city.deptCode}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
