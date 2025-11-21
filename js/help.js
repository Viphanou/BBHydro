import { UI } from './ui.js';

export const Help = {
    init: () => {
        // 1. Generate Table of Contents (TOC)
        const tocContainer = document.getElementById('help-toc');
        const contentContainer = document.getElementById('help-content');
        
        if (tocContainer && contentContainer) {
            tocContainer.innerHTML = ''; // Clear existing
            const sections = contentContainer.querySelectorAll('section');

            sections.forEach((section, index) => {
                const header = section.querySelector('h2');
                if (header) {
                    // Assign ID for scrolling
                    const sectionId = `help-section-${index}`;
                    section.id = sectionId;

                    // Create Sidebar Link
                    const link = document.createElement('a');
                    link.href = `#${sectionId}`;
                    link.className = "block py-1 px-2 text-gray-600 hover:bg-blue-50 hover:text-blue-600 rounded text-sm transition-colors cursor-pointer";
                    link.textContent = header.textContent;
                    
                    // Smooth Scroll Listener
                    link.addEventListener('click', (e) => {
                        e.preventDefault();
                        document.getElementById(sectionId).scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });

                    tocContainer.appendChild(link);
                }
            });
        }

        // 2. Search Functionality
        const searchInput = document.getElementById('help-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const term = e.target.value.toLowerCase();
                const sections = document.querySelectorAll('#help-content section');

                sections.forEach(sec => {
                    const text = sec.textContent.toLowerCase();
                    // Show if text matches, hide if not
                    if (text.includes(term)) {
                        sec.classList.remove('hidden');
                    } else {
                        sec.classList.add('hidden');
                    }
                });
            });
        }
    }
};