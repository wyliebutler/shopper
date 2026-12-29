import { Plus, Minus, Camera, Mic, ScanBarcode, X } from 'lucide-react'

export default function AddForm({
    inputRef,
    inputValue,
    setInputValue,
    quantity,
    setQuantity,
    stores,
    effectiveStoreId,
    isFilterLockedStore,
    onSelectStoreChip,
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

    const handleSubmit = (e) => {
        e.preventDefault()
        onAddItem()
    }

    const keepFocus = (e) => {
        // Keep mobile virtual keyboard open when tapping quantity, store chips, or '+'
        e.preventDefault()
    }

    const placeholder = activeStore
        ? `Add to ${activeStore.name}...`
        : 'Add a new item...'

    return (
        <form onSubmit={handleSubmit} className="add-form">
            {/* Row 1: Full-width clean text input + Add button */}
            <div className="add-bar-row">
                <div className="add-input-shell" style={activeStore ? { borderColor: `${activeStore.color}66` } : undefined}>
                    {activeStore && (
                        <span
                            className="input-store-dot"
                            style={{ background: activeStore.color }}
                            title={activeStore.name}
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
                            <X size={17} />
                        </button>
                    )}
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

            {/* Row 2: Large thumb-friendly Quantity Stepper + Camera / Voice / Barcode tools */}
            <div className="add-controls-row">
                <div className={`qty-bar-control ${quantity > 1 ? 'active' : ''}`} onMouseDown={keepFocus}>
                    <span className="qty-bar-label">Qty</span>
                    <button
                        type="button"
                        className="qty-bar-btn"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity(q => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                    >
                        <Minus size={17} strokeWidth={2.5} />
                    </button>
                    <span className="qty-bar-value">{quantity}</span>
                    <button
                        type="button"
                        className="qty-bar-btn"
                        onClick={() => setQuantity(q => Math.min(99, q + 1))}
                        aria-label="Increase quantity"
                    >
                        <Plus size={17} strokeWidth={2.5} />
                    </button>
                </div>

                <div className="media-tools">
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
                                className="media-tool-btn"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploading}
                                title="Snap photo to identify item with AI"
                                aria-label="Identify item from photo"
                            >
                                {uploading ? <span className="mini-pulse">•••</span> : <Camera size={19} />}
                            </button>
                        </>
                    )}

                    <button
                        type="button"
                        className={`media-tool-btn ${isListening ? 'listening' : ''}`}
                        onClick={onVoiceInput}
                        disabled={uploading || isListening}
                        title="Voice input"
                        aria-label="Voice input"
                    >
                        <Mic size={19} />
                    </button>

                    <button
                        type="button"
                        className="media-tool-btn"
                        onClick={onShowScanner}
                        disabled={uploading || isListening}
                        title="Scan barcode"
                        aria-label="Scan barcode"
                    >
                        <ScanBarcode size={19} />
                    </button>
                </div>
            </div>

            {/* Row 3: 1-tap Store Target Chips (shown when viewing 'All' and stores exist) */}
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
                            </button>
                        )
                    })}
                </div>
            )}
        </form>
    )
}
