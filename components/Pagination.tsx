import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
    currentPage: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    totalItems?: number;
    itemsPerPage?: number;
}

export const Pagination: React.FC<PaginationProps> = ({ 
    currentPage, 
    totalPages, 
    onPageChange,
    totalItems,
    itemsPerPage
}) => {
    const [jumpInput, setJumpInput] = useState<string>(String(currentPage));

    useEffect(() => {
        setJumpInput(String(currentPage));
    }, [currentPage]);

    if (totalPages <= 1) return null;

    const startItem = itemsPerPage ? ((currentPage - 1) * itemsPerPage) + 1 : undefined;
    const endItem = itemsPerPage && totalItems ? Math.min(currentPage * itemsPerPage, totalItems) : undefined;

    const handleJumpSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const parsed = parseInt(jumpInput.trim(), 10);
        if (isNaN(parsed)) {
            setJumpInput(String(currentPage));
            return;
        }
        const targetPage = Math.max(1, Math.min(totalPages, parsed));
        setJumpInput(String(targetPage));
        if (targetPage !== currentPage) {
            onPageChange(targetPage);
        }
    };

    return (
        <div className="flex items-center justify-between px-4 py-3 border-t border-brand-border sm:px-6">
            {/* Mobile view */}
            <div className="flex flex-1 items-center justify-between gap-2 sm:hidden">
                <button
                    type="button"
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="relative inline-flex items-center rounded-md border border-brand-border bg-brand-surface px-3 py-1.5 text-xs font-medium text-brand-textPrimary hover:bg-brand-bg/50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Previous
                </button>
                <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5 text-xs text-brand-textSecondary">
                    <span>Page</span>
                    <input
                        type="number"
                        min={1}
                        max={totalPages}
                        value={jumpInput}
                        onChange={(e) => setJumpInput(e.target.value)}
                        aria-label="Jump to page"
                        className="w-14 rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs font-medium text-brand-textPrimary text-center outline-none focus:border-brand-primary"
                    />
                    <span>/ {totalPages}</span>
                    <button
                        type="submit"
                        className="rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs font-medium text-brand-textPrimary hover:bg-brand-bg/50"
                    >
                        Go
                    </button>
                </form>
                <button
                    type="button"
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="relative inline-flex items-center rounded-md border border-brand-border bg-brand-surface px-3 py-1.5 text-xs font-medium text-brand-textPrimary hover:bg-brand-bg/50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Next
                </button>
            </div>
            
            {/* Desktop view */}
            <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between gap-4">
                <div>
                    {totalItems !== undefined && startItem !== undefined && endItem !== undefined ? (
                        <p className="text-sm text-brand-textSecondary">
                            Showing <span className="font-medium text-brand-textPrimary">{startItem}</span> to{' '}
                            <span className="font-medium text-brand-textPrimary">{endItem}</span> of{' '}
                            <span className="font-medium text-brand-textPrimary">{totalItems}</span> results
                        </p>
                    ) : (
                        <p className="text-sm text-brand-textSecondary">
                            Page <span className="font-medium text-brand-textPrimary">{currentPage}</span> of{' '}
                            <span className="font-medium text-brand-textPrimary">{totalPages}</span>
                        </p>
                    )}
                </div>
                <div className="flex items-center gap-3">
                    <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5 text-xs text-brand-textSecondary">
                        <label htmlFor="pagination-jump-page" className="font-medium">
                            Jump to
                        </label>
                        <input
                            id="pagination-jump-page"
                            type="number"
                            min={1}
                            max={totalPages}
                            value={jumpInput}
                            onChange={(e) => setJumpInput(e.target.value)}
                            className="w-16 rounded-md border border-brand-border bg-brand-surface px-2 py-1.5 text-xs font-medium text-brand-textPrimary text-center outline-none focus:border-brand-primary"
                        />
                        <span>of {totalPages}</span>
                        <button
                            type="submit"
                            className="rounded-md border border-brand-border bg-brand-surface px-2.5 py-1.5 text-xs font-semibold text-brand-textPrimary hover:bg-brand-bg/50 transition-colors"
                        >
                            Go
                        </button>
                    </form>
                    <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                        <button
                            type="button"
                            onClick={() => onPageChange(currentPage - 1)}
                            disabled={currentPage === 1}
                            className="relative inline-flex items-center rounded-l-md px-2 py-2 text-brand-textSecondary ring-1 ring-inset ring-brand-border hover:bg-brand-bg/50 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <span className="sr-only">Previous</span>
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                        
                        <button
                            type="button"
                            onClick={() => onPageChange(currentPage + 1)}
                            disabled={currentPage === totalPages}
                            className="relative inline-flex items-center rounded-r-md px-2 py-2 text-brand-textSecondary ring-1 ring-inset ring-brand-border hover:bg-brand-bg/50 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <span className="sr-only">Next</span>
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </nav>
                </div>
            </div>
        </div>
    );
};
