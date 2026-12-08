import { resolveApiBase } from '../../utils/api-base';
import React, { useState, useEffect, useId, useRef } from 'react';

export interface CollegeOption {
  id: string;
  name: string;
  city?: string;
  state?: string;
  aliases?: string[];
  sizeCategory?: 'large' | 'small';
}

interface CollegeTypeaheadProps {
  inputId?: string;
  value: string;
  collegeId?: string;
  onChange: (collegeName: string, collegeId?: string) => void;
  required?: boolean;
  placeholder?: string;
  apiBase?: string;
}

export default function CollegeTypeahead({
  inputId,
  value,
  collegeId,
  onChange,
  required = true,
  placeholder = 'Type or select college (e.g. Chalapathi, IIT, NIT, BITS)...',
  apiBase,
}: CollegeTypeaheadProps) {
  const [searchTerm, setSearchTerm] = useState(value);
  const listboxId = useId();
  const [resultsQuery, setResultsQuery] = useState<string | null>(null);
  const [results, setResults] = useState<CollegeOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchComplete, setSearchComplete] = useState(false);
  const [retrySearch, setRetrySearch] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [showUnlistedModal, setShowUnlistedModal] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasCurrentResults = !loading && !searchError && resultsQuery === searchTerm.trim();
  const hasOptions = isOpen && hasCurrentResults && results.length > 0;

  // Cache for default / initial colleges list
  const defaultCollegesRef = useRef<CollegeOption[] | null>(null);

  // Unlisted college submission state
  const [unlistedName, setUnlistedName] = useState('');
  const [unlistedCity, setUnlistedCity] = useState('');
  const [unlistedState, setUnlistedState] = useState('');
  const [submittingUnlisted, setSubmittingUnlisted] = useState(false);
  const [unlistedError, setUnlistedError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const baseUrl = resolveApiBase(apiBase);

  // Synchronize input when value changes externally (e.g. from captain pre-fill)
  useEffect(() => {
    setSearchTerm(value);
  }, [value]);

  // Handle outside clicks to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch colleges: loads initial list on open when empty, or debounces search when query is typed.
  useEffect(() => {
    setSearchError(null);
    setHighlightedIndex(-1);
    if (!isOpen) {
      setLoading(false);
      return;
    }

    const query = searchTerm.trim();
    setResultsQuery(null);
    const controller = new AbortController();

    // When dropdown is opened without query, show initial catalog of approved institutions
    if (!query) {
      if (defaultCollegesRef.current && defaultCollegesRef.current.length > 0) {
        setResults(defaultCollegesRef.current);
        setResultsQuery(query);
        setSearchComplete(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      fetch(`${baseUrl}/api/colleges`, { signal: controller.signal })
        .then((res) => res.json())
        .then((data) => {
          if (!controller.signal.aborted) {
            if (data.success && Array.isArray(data.colleges)) {
              defaultCollegesRef.current = data.colleges;
              setResults(data.colleges);
              setResultsQuery(query);
              setSearchComplete(true);
            } else {
              throw new Error('Failed to load institutions');
            }
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchError('Institution list is unavailable. Please retry or contact the organizing team.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });

      return () => controller.abort();
    }

    // Debounced search when query is typed
    setLoading(true);
    setSearchComplete(false);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${baseUrl}/api/colleges?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.colleges)) {
          throw new Error('Unable to search institutions. Please try again.');
        }
        if (!controller.signal.aborted) {
          setResults(data.colleges);
          setResultsQuery(query);
          setSearchComplete(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchError('Institution search is unavailable. Please retry or contact the organizing team.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm, isOpen, baseUrl, retrySearch]);

  const handleSelectCollege = (col: CollegeOption) => {
    setSearchTerm(col.name);
    onChange(col.name, col.id);
    clearInputValidation();
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  // Selecting a suggestion updates the controlled value without a native
  // input event. Clear errors attached by the delegated browser validator.
  const clearInputValidation = () => {
    const input = inputRef.current;
    if (!input) return;
    input.setCustomValidity('');
    input.removeAttribute('aria-invalid');
    const error = input.nextElementSibling;
    if (error instanceof HTMLElement && error.classList.contains('field-validation-error')) {
      const ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== error.id);
      if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
      else input.removeAttribute('aria-describedby');
      error.remove();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.value;
    setSearchTerm(nextVal);
    // User is altering the text, clear collegeId until selected or keep typed name
    onChange(nextVal, undefined);
    setIsOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      return;
    }

    if (!hasOptions) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < results.length) {
        e.preventDefault();
        handleSelectCollege(results[highlightedIndex]);
      }
    }
  };

  const handleOpenUnlisted = () => {
    setUnlistedName(searchTerm.trim());
    setUnlistedCity('');
    setUnlistedState('');
    setUnlistedError(null);
    setShowUnlistedModal(true);
    setIsOpen(false);
  };

  const handleSubmitUnlisted = async (e?: React.SubmitEvent | React.MouseEvent) => {
    if (e && 'preventDefault' in e) e.preventDefault();
    const trimmed = unlistedName.trim();
    if (!trimmed) {
      setUnlistedError('College name is required');
      return;
    }
    if (trimmed.length < 2) {
      setUnlistedError('College name must be at least 2 characters');
      return;
    }

    setSubmittingUnlisted(true);
    setUnlistedError(null);

    try {
      const res = await fetch(`${baseUrl}/api/colleges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          city: unlistedCity.trim() || undefined,
          state: unlistedState.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to submit college (status ${res.status}).`);
      }

      const created = data.college;
      setSearchTerm(created.name);
      onChange(created.name, created.id);
      clearInputValidation();
      setShowUnlistedModal(false);
    } catch (err: any) {
      setUnlistedError(err.message || 'Error submitting unlisted college.');
    } finally {
      setSubmittingUnlisted(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={hasOptions ? listboxId : undefined}
          aria-activedescendant={hasOptions && highlightedIndex >= 0 ? `${listboxId}-${highlightedIndex}` : undefined}
          required={required}
          minLength={2}
          maxLength={200}
          placeholder={placeholder}
          value={searchTerm}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          className="form-input"
          style={{
            padding: '9px 12px',
            paddingRight: collegeId ? '110px' : '40px',
            fontSize: '13px',
            width: '100%',
          }}
          autoComplete="off"
        />

        {collegeId ? (
          <span
            style={{
              position: 'absolute',
              right: '34px',
              fontSize: '10px',
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              color: '#059669',
              background: '#ECFDF5',
              border: '1px solid #A7F3D0',
              padding: '2px 6px',
              borderRadius: '4px',
              pointerEvents: 'none',
            }}
          >
            ✓ Linked
          </span>
        ) : searchTerm.trim().length >= 2 && !loading ? (
          <span
            style={{
              position: 'absolute',
              right: '34px',
              fontSize: '10px',
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              color: '#D97706',
              background: '#FFFBEB',
              border: '1px solid #FCD34D',
              padding: '2px 6px',
              borderRadius: '4px',
              pointerEvents: 'none',
            }}
            title="Custom institution: Will be auto-submitted as a new college request for admin review upon squad registration."
          >
            ✓ Custom
          </span>
        ) : null}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          tabIndex={-1}
          aria-label={isOpen ? 'Close institutions dropdown' : 'Open institutions dropdown'}
          style={{
            position: 'absolute',
            right: '8px',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#64748B',
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 20 20"
            fill="currentColor"
            style={{
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease',
            }}
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      </div>

      {/* Autocomplete Dropdown */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 50,
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '8px',
            boxShadow: '4px 4px 0 #0B0F19',
            maxHeight: '280px',
            overflowY: 'auto',
          }}
        >
          {loading && (
            <div style={{ padding: '10px 14px', fontSize: '12px', color: '#64748B' }}>
              Loading institutions...
            </div>
          )}

          {hasOptions && (
            <div>
              <div
                style={{
                  padding: '6px 12px',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: '#64748B',
                  background: '#F8FAFC',
                  borderBottom: '1px solid #E2E8F0',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>{searchTerm.trim() ? 'Matching Institutions' : 'Select Institution'}</span>
                <span>{results.length} available</span>
              </div>
              <div role="listbox" id={listboxId}>
                {results.map((col, idx) => {
                  const isSelected = collegeId === col.id;
                  const isHighlighted = highlightedIndex === idx;
                  return (
                    <button
                      key={col.id}
                      id={`${listboxId}-${idx}`}
                      tabIndex={-1}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelectCollege(col)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 12px',
                        border: 'none',
                        borderBottom: '1px solid #F1F5F9',
                        background: isHighlighted ? '#EEF2FF' : isSelected ? '#F8FAFC' : '#FFFFFF',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        transition: 'background 0.1s ease',
                      }}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '13px', color: '#0B0F19' }}>
                          {col.name}
                        </div>
                        {(col.city || col.state) && (
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            {[col.city, col.state].filter(Boolean).join(', ')}
                          </div>
                        )}
                      </div>
                      {col.sizeCategory && (
                        <span
                          style={{
                            fontFamily: "'JetBrains Mono', monospace",
                            fontSize: '9.5px',
                            textTransform: 'uppercase',
                            padding: '2px 6px',
                            borderRadius: '3px',
                            background: col.sizeCategory === 'large' ? '#EEF2FF' : '#F1F5F9',
                            color: col.sizeCategory === 'large' ? '#4F46E5' : '#475569',
                            border: `1px solid ${col.sizeCategory === 'large' ? '#C7D2FE' : '#E2E8F0'}`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {col.sizeCategory}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {searchError && (
            <div role="alert" style={{ padding: '12px 14px', fontSize: '12.5px', color: '#b91c1c' }}>
              {searchError}{' '}
              <button type="button" onClick={() => setRetrySearch(value => value + 1)}>Retry search</button>
            </div>
          )}
          {!loading && !searchError && searchComplete && results.length === 0 && searchTerm.trim().length > 0 && (
            <div style={{ padding: '12px 14px', fontSize: '12.5px', color: '#475569', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
              No approved institution found matching <strong>"{searchTerm}"</strong>. Don't worry! This custom institution will be <strong>automatically submitted for admin review and approval</strong> when your squad registers.
            </div>
          )}

          {/* Action to add unlisted college */}
          <div
            style={{
              padding: '8px 12px',
              background: '#F8FAFC',
              borderTop: '1px solid #E2E8F0',
            }}
          >
            <button
              type="button"
              onClick={handleOpenUnlisted}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#FF5500',
                background: '#FFF1EB',
                border: '1px solid #FFD9CC',
                borderRadius: '6px',
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              + Add City & State details for unlisted college (optional)
            </button>
          </div>
        </div>
      )}

      {/* Modal for adding unlisted college */}
      {showUnlistedModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 15, 25, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '12px',
              boxShadow: '6px 6px 0 #0B0F19',
              maxWidth: '460px',
              width: '100%',
              padding: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
                Add Unlisted College
              </h3>
              <button
                type="button"
                onClick={() => setShowUnlistedModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B' }}
              >
                ✕
              </button>
            </div>

            <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 16px', lineHeight: 1.5 }}>
              Your college will be saved as pending administrative verification. Your squad registration will proceed smoothly without delay!
            </p>

            {unlistedError && (
              <div
                style={{
                  background: '#FEE2E2',
                  color: '#DC2626',
                  fontSize: '12px',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid #FCA5A5',
                  marginBottom: '14px',
                }}
              >
                <div>{unlistedError}</div>
                <button
                  type="button"
                  onClick={() => {
                    const fallbackName = unlistedName.trim() || searchTerm.trim();
                    if (fallbackName) {
                      setSearchTerm(fallbackName);
                      onChange(fallbackName, undefined);
                      setShowUnlistedModal(false);
                    }
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#C2410C',
                    textDecoration: 'underline',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                    marginTop: '6px',
                    display: 'inline-block',
                  }}
                >
                  ➔ Continue registration with "{unlistedName.trim() || searchTerm.trim()}" anyway
                </button>
              </div>
            )}

            <div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>
                  COLLEGE / INSTITUTION NAME *
                </label>
                <input
                  maxLength={200}
                  minLength={2}
                  type="text"
                  required
                  value={unlistedName}
                  onChange={(e) => setUnlistedName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmitUnlisted();
                    }
                  }}
                  placeholder="e.g. Chalapathi Institute of Technology"
                  className="form-input"
                  style={{ width: '100%', padding: '8px 12px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>
                    CITY
                  </label>
                  <input
                    maxLength={100}
                    type="text"
                    value={unlistedCity}
                    onChange={(e) => setUnlistedCity(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSubmitUnlisted();
                      }
                    }}
                    placeholder="e.g. Guntur"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 12px', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>
                    STATE
                  </label>
                  <input
                    maxLength={100}
                    type="text"
                    value={unlistedState}
                    onChange={(e) => setUnlistedState(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSubmitUnlisted();
                      }
                    }}
                    placeholder="e.g. Andhra Pradesh"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 12px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShowUnlistedModal(false)}
                  className="btn-builder-white"
                  style={{ padding: '8px 16px', fontSize: '12.5px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitUnlisted()}
                  disabled={submittingUnlisted}
                  className="btn-builder-orange"
                  style={{ padding: '8px 18px', fontSize: '12.5px', cursor: 'pointer', border: 'none' }}
                >
                  {submittingUnlisted ? 'Submitting...' : 'Confirm & Select'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
