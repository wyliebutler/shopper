import { Plus, Minus, Camera, Mic, ScanBarcode, Sparkles, X } from 'lucide-react'

export default function AddForm({
    inputRef,
    inputValue,
    setInputValue,
    quantity,
    setQuantity,
    stores,
    effectiveStoreId,
    isStoreAutoMatched,
    isFilterLockedStore,
    onSelectStoreChip,
    quickSuggestions,
    onQuickAddSuggestion,
    onDismissSuggestion,
    uploading,
    onAddItem,
    fileInputRef,
    onImageUpload,
    onVoiceInput,
    isListening,
    onShowScanner,
    aiEnabled
}) {
    const activeStore = stores.find(s => s.id.toString() === effectiveStoreId)
    const showQtyControl = Boolean(inputValue.trim()) || quantity > 1

    const handleSubmit = (e) => {
        e.preventDefault()
        onAddItem()
    }

    const keepFocus = (e) => {
        // Keep mobile virtual keyboard open when tapping quick chips, quantity, or '+'
        e.preventDefault()
    }

    const placeholder = activeStore
        ? `Add to ${activeStore.name}...`
        : 'Add item (e.g. Milk or 2x Milk)...'

    return (
        <form onSubmit={handleSubmit} className="add-form">
            <div className="add-bar-row">
                <div className="add-input-shell" style={activeStore ? { borderColor: `${activeStore.color}66` } : undefined}>
                    {activeStore && (
                        <span
                            className="input-store-dot"
                            style={{ background: activeStore.color }}
                            title={isStoreAutoMatched ? `Auto-matched to ${activeStore.name}` : activeStore.name}
                        />
                    )}
                    <input
                        ref={inputRef}
                        type="text"
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        placeholder={placeholder}
                        disabled={uploading}
                        className="add-text-input"
                        enterKeyHint="done"
                        autoComplete="off"
                    />

                    {showQtyControl && (
                        quantity === 1 ? (
                            <button
                                type="button"
                                className="qty-bump-pill"
                                onMouseDown={keepFocus}
                                onClick={() => setQuantity(2)}
                                title="Set quantity (tap to increase)"
                            >
                                1×
                            </button>
                        ) : (
                            <div className="qty-stepper" onMouseDown={keepFocus}>
                                <button
                                    type="button"
                                    className="qty-step-btn"
                                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                                    aria-label="Decrease quantity"
                                >
                                    <Minus size={12} />
                                </button>
                                <span className="qty-step-val">{quantity}×</span>
                                <button
                                    type="button"
                                    className="qty-step-btn"
                                    onClick={() => setQuantity(q => Math.min(99, q + 1))}
                                    aria-label="Increase quantity"
                                >
                                    <Plus size={12} />
                                </button>
                            </div>
                        )
                    )}

                    {inputValue && (
                        <button
                            type="button"
                            className="inline-tool-btn"
                            onMouseDown={keepFocus}
                            onClick={() => {
                                setInputValue('')
                                setQuantity(1)
                            }}
                            title="Clear input"
                            aria-label="Clear input"
                        >
                            <X size={16} />
                        </button>
                    )}

                    <div className="inline-tools">
                        {aiEnabled && (
                            <>
                                <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    ref={fileInputRef}
                                    onChange={onImageUpload}
                                    style={{ display: 'none' }}
                                />
                                <button
                                    type="button"
                                    className="inline-tool-btn"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={uploading}
                                    title="Snap photo to identify item with AI"
                                    aria-label="Identify item from photo"
                                >
                                    {uploading ? <span className="mini-pulse">•••</span> : <Camera size={18} />}
                                </button>
                            </>
                        )}

                        <button
                            type="button"
                            className={`inline-tool-btn ${isListening ? 'listening' : ''}`}
                            onClick={onVoiceInput}
                            disabled={uploading || isListening}
                            title="Voice input"
                            aria-label="Voice input"
                        >
                            <Mic size={18} />
                        </button>

                        <button
                            type="button"
                            className="inline-tool-btn"
                            onClick={onShowScanner}
                            disabled={uploading || isListening}
                            title="Scan barcode"
                            aria-label="Scan barcode"
                        >
                            <ScanBarcode size={18} />
                        </button>
                    </div>
                </div>

                <button
                    type="submit"
                    className="btn-primary add-submit-btn"
                    onMouseDown={keepFocus}
                    disabled={uploading || !inputValue.trim()}
                    title="Add item"
                    aria-label="Add item"
                >
                    <Plus size={22} />
                </button>
            </div>

            {/* 1-tap Store Target Chips (shown when viewing 'All' and stores exist) */}
            {!isFilterLockedStore && stores.length > 0 && (
                <div className="store-chip-strip hide-scrollbar" aria-label="Target store">
                    <span className="strip-label">To:</span>
                    <button
                        type="button"
                        onMouseDown={keepFocus}
                        onClick={() => onSelectStoreChip('')}
                        className={`store-target-chip ${effectiveStoreId === '' ? 'selected' : ''}`}
                    >
                        General
                    </button>
                    {stores.map(store => {
                        const isSelected = effectiveStoreId === store.id.toString()
                        return (
                            <button
                                key={store.id}
                                type="button"
                                onMouseDown={keepFocus}
                                onClick={() => onSelectStoreChip(store.id.toString())}
                                className={`store-target-chip ${isSelected ? 'selected' : ''}`}
                                style={{
                                    borderColor: isSelected ? store.color : 'rgba(255,255,255,0.18)',
                                    background: isSelected ? `${store.color}28` : 'rgba(255,255,255,0.05)'
                                }}
                            >
                                <span className="chip-dot" style={{ background: store.color }} />
                                <span>{store.name}</span>
                                {isSelected && isStoreAutoMatched && (
                                    <Sparkles size={11} style={{ opacity: 0.85 }} title="Remembered store" />
                                )}
                            </button>
                        )
                    })}
                </div>
            )}

            {/* 1-tap Quick-Add Frequent / Matching Staples */}
            {quickSuggestions.length > 0 && (
                <div className="suggestions-strip hide-scrollbar" aria-label="Quick add suggestions">
                    {quickSuggestions.map(sug => {
                        const sugStore = sug.store_id ? stores.find(s => s.id === sug.store_id) : null
                        return (
                            <div key={sug.normalized_text} className="suggestion-pill">
                                <button
                                    type="button"
                                    className="suggestion-add-btn"
                                    onMouseDown={keepFocus}
                                    onClick={() => onQuickAddSuggestion(sug)}
                                    title={sugStore ? `Add ${sug.text} (${sugStore.name})` : `Add ${sug.text}`}
                                >
                                    <Plus size={12} />
                                    <span>{sug.text}</span>
                                    {sugStore && (
                                        <span
                                            className="chip-dot"
                                            style={{ background: sugStore.color }}
                                            title={sugStore.name}
                                        />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    className="suggestion-remove-btn"
                                    onMouseDown={keepFocus}
                                    onClick={() => onDismissSuggestion(sug.normalized_text)}
                                    title="Remove from suggestions"
                                    aria-label={`Remove ${sug.text} suggestion`}
                                >
                                    <X size={11} />
                                </button>
                            </div>
                        )
                    })}
                </div>
            )}
        </form>
    )
}
