import { useState, useEffect, useRef } from 'react'
import { Check, X, Pencil, Trash2, Store, Plus, Minus } from 'lucide-react'

export default function ItemCard({
    item,
    isStoreMode,
    isEditing,
    editText,
    setEditText,
    editQuantity,
    setEditQuantity,
    stores,
    onSaveEdit,
    onCancelEdit,
    onToggle,
    onChangeQuantity,
    onQuickChangeStore,
    onDelete,
    onStartEdit,
    color
}) {
    const [showStorePicker, setShowStorePicker] = useState(false)
    const itemRef = useRef(null)
    const itemStore = item.store_id ? stores.find(s => s.id === item.store_id) : null
    const qty = Math.max(1, Number(item.quantity) || 1)

    // Scroll the entire edit card (including Save/Cancel row) comfortably above the mobile keyboard
    useEffect(() => {
        if (!isEditing) return

        const scrollCardAboveKeyboard = () => {
            if (!itemRef.current) return
            itemRef.current.scrollIntoView({
                behavior: 'smooth',
                block: 'center'
            })
        }

        const t1 = setTimeout(scrollCardAboveKeyboard, 80)
        const t2 = setTimeout(scrollCardAboveKeyboard, 320)

        const vv = window.visualViewport
        if (vv) {
            vv.addEventListener('resize', scrollCardAboveKeyboard)
        }

        return () => {
            clearTimeout(t1)
            clearTimeout(t2)
            if (vv) {
                vv.removeEventListener('resize', scrollCardAboveKeyboard)
            }
        }
    }, [isEditing])

    const handleRowClick = () => {
        if (isEditing) return
        onToggle(item.id, item.completed)
    }

    const handleEditKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            onSaveEdit(item.id)
        } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancelEdit()
        }
    }

    const handlePickStore = (newStoreId) => {
        setShowStorePicker(false)
        onQuickChangeStore(item.id, newStoreId)
    }

    return (
        <li
            ref={itemRef}
            className={`item ${item.completed ? 'completed' : ''} ${isEditing ? 'editing' : ''}`}
            style={isStoreMode ? { borderLeftColor: color } : undefined}
            onClick={handleRowClick}
        >
            <div className="item-main-row">
                {!isEditing && (
                    <button
                        type="button"
                        className={`check-circle ${item.completed ? 'checked' : ''}`}
                        onClick={(e) => {
                            e.stopPropagation()
                            onToggle(item.id, item.completed)
                        }}
                        aria-label={item.completed ? 'Mark incomplete' : 'Mark complete'}
                        style={!item.completed && itemStore ? { borderColor: `${itemStore.color}aa` } : undefined}
                    >
                        {item.completed && <Check size={isStoreMode ? 16 : 13} strokeWidth={3} />}
                    </button>
                )}

                {item.image_path && !isEditing && (
                    <img
                        src={item.image_path}
                        alt={item.text}
                        className="item-thumb"
                        style={{
                            width: isStoreMode ? '64px' : '44px',
                            height: isStoreMode ? '64px' : '44px'
                        }}
                    />
                )}

                {isEditing ? (
                    <div
                        className="item-edit-stack"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <input
                            type="text"
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            onKeyDown={handleEditKeyDown}
                            autoFocus
                            className="item-edit-input"
                        />
                        <div className="item-edit-toolbar">
                            <div className="qty-stepper" onMouseDown={(e) => e.preventDefault()}>
                                <button
                                    type="button"
                                    className="qty-step-btn"
                                    onClick={() => setEditQuantity(q => Math.max(1, q - 1))}
                                    aria-label="Decrease quantity"
                                >
                                    <Minus size={15} strokeWidth={2.5} />
                                </button>
                                <span className="qty-step-val">{editQuantity}×</span>
                                <button
                                    type="button"
                                    className="qty-step-btn"
                                    onClick={() => setEditQuantity(q => Math.min(99, q + 1))}
                                    aria-label="Increase quantity"
                                >
                                    <Plus size={15} strokeWidth={2.5} />
                                </button>
                            </div>
                            <div className="item-edit-actions">
                                <button
                                    type="button"
                                    onClick={onCancelEdit}
                                    className="edit-action-btn cancel"
                                    title="Cancel (Esc)"
                                >
                                    <X size={17} strokeWidth={2.5} />
                                    <span>Cancel</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onSaveEdit(item.id)}
                                    className="edit-action-btn save"
                                    title="Save (Enter)"
                                >
                                    <Check size={17} strokeWidth={2.5} />
                                    <span>Save</span>
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="item-label-group">
                            <span
                                className="item-text"
                                onDoubleClick={(e) => {
                                    if (!isStoreMode) {
                                        e.stopPropagation()
                                        onStartEdit(item)
                                    }
                                }}
                            >
                                {item.text}
                            </span>

                            {isStoreMode && qty > 1 && (
                                <span className="qty-badge-store">×{qty}</span>
                            )}
                        </div>

                        {!isStoreMode && (
                            <div className="item-actions" onClick={(e) => e.stopPropagation()}>
                                {qty > 1 ? (
                                    <div className="qty-stepper">
                                        <button
                                            type="button"
                                            className="qty-step-btn"
                                            onClick={() => onChangeQuantity(item.id, qty - 1)}
                                            title="Decrease quantity"
                                            aria-label="Decrease quantity"
                                        >
                                            <Minus size={15} strokeWidth={2.5} />
                                        </button>
                                        <span className="qty-step-val">{qty}×</span>
                                        <button
                                            type="button"
                                            className="qty-step-btn"
                                            onClick={() => onChangeQuantity(item.id, qty + 1)}
                                            title="Increase quantity"
                                            aria-label="Increase quantity"
                                        >
                                            <Plus size={15} strokeWidth={2.5} />
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => onChangeQuantity(item.id, 2)}
                                        className="qty-plus-one-btn"
                                        title="Increase quantity (+1)"
                                    >
                                        +1
                                    </button>
                                )}

                                {stores.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowStorePicker(prev => !prev)}
                                        className={`btn-icon ${showStorePicker ? 'active-tool' : ''}`}
                                        title={itemStore ? `Store: ${itemStore.name} (tap to move)` : 'Assign store'}
                                        style={itemStore ? { color: itemStore.color } : undefined}
                                    >
                                        <Store size={17} />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowStorePicker(false)
                                        onStartEdit(item)
                                    }}
                                    className="btn-icon"
                                    title="Rename item"
                                >
                                    <Pencil size={17} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onDelete(item.id)}
                                    className="btn-icon btn-delete"
                                    title="Delete item"
                                >
                                    <Trash2 size={17} />
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* 1-Tap Inline Store Reassign Bar */}
            {!isStoreMode && !isEditing && showStorePicker && stores.length > 0 && (
                <div
                    className="inline-store-picker hide-scrollbar"
                    onClick={(e) => e.stopPropagation()}
                >
                    <button
                        type="button"
                        onClick={() => handlePickStore(null)}
                        className={`store-target-chip compact ${!item.store_id ? 'selected' : ''}`}
                    >
                        General
                    </button>
                    {stores.map(s => {
                        const active = item.store_id === s.id
                        return (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => handlePickStore(s.id)}
                                className={`store-target-chip compact ${active ? 'selected' : ''}`}
                                style={{
                                    borderColor: active ? s.color : 'rgba(255,255,255,0.18)',
                                    background: active ? `${s.color}28` : 'rgba(255,255,255,0.06)'
                                }}
                            >
                                <span className="chip-dot" style={{ background: s.color }} />
                                <span>{s.name}</span>
                            </button>
                        )
                    })}
                </div>
            )}
        </li>
    )
}
