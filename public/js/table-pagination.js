document.addEventListener('DOMContentLoaded', () => {
  const tables = document.querySelectorAll('table');
  tables.forEach((table, index) => {
    // If the table already has pagination controls, skip it (like dashboard)
    if (table.nextElementSibling && table.nextElementSibling.id === 'pagination-controls') return;
    
    // Don't paginate small tables
    const tbody = table.querySelector('tbody');
    if (!tbody) return;
    
    const rows = Array.from(tbody.querySelectorAll('tr'));
    const itemsPerPage = 10;
    if (rows.length <= itemsPerPage) return;
    
    const totalPages = Math.ceil(rows.length / itemsPerPage);
    let currentPage = 1;
    
    const controls = document.createElement('div');
    controls.className = 'pagination-controls';
    controls.style.cssText = 'display:flex; justify-content:center; gap:0.5rem; margin-top:1.5rem; flex-wrap:wrap;';
    table.parentNode.insertBefore(controls, table.nextSibling);
    
    function renderPage(page) {
      rows.forEach(r => r.style.display = 'none');
      const start = (page - 1) * itemsPerPage;
      const end = start + itemsPerPage;
      rows.slice(start, end).forEach(r => r.style.display = '');
      
      controls.innerHTML = '';
      for (let i = 1; i <= totalPages; i++) {
        // Show only +- 2 pages around current page to avoid massive lists
        if (totalPages > 7) {
          if (i !== 1 && i !== totalPages && Math.abs(i - page) > 2) {
             if (i === 2 || i === totalPages - 1) {
               const elps = document.createElement('span');
               elps.innerText = '...';
               elps.style.padding = '0.3rem';
               elps.style.color = 'var(--text-muted)';
               controls.appendChild(elps);
             }
             continue;
          }
        }
        
        const btn = document.createElement('button');
        btn.innerText = i;
        btn.className = 'btn ' + (i === page ? 'btn-primary' : 'btn-outline');
        btn.style.padding = '0.3rem 0.7rem';
        btn.style.fontSize = '0.85rem';
        btn.onclick = (e) => {
          e.preventDefault();
          currentPage = i;
          renderPage(currentPage);
        };
        controls.appendChild(btn);
      }
    }
    renderPage(currentPage);
  });
});
