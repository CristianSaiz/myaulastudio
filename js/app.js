// ==========================================================================
// Orquestador Principal de la Aplicación (UI, Eventos y Estado Reactivo)
// ==========================================================================

// --------------------------------------------------------------------------
// 1. SELECTORES DEL DOM
// --------------------------------------------------------------------------
const subjectSelect = document.getElementById('subject');
const problemInput = document.getElementById('problemInput');
const problemLabel = document.getElementById('problemLabel');
const resolveBtn = document.getElementById('resolveBtn');
const solutionContainer = document.getElementById('solutionContainer');
const downloadStudentPdfBtn = document.getElementById('downloadStudentPdfBtn');
const downloadTeacherPdfBtn = document.getElementById('downloadTeacherPdfBtn');
const newExerciseBtn = document.getElementById('newExerciseBtn');
const aiWarningBanner = document.getElementById('aiWarningBanner');

// Banner de aviso de la IA (fuera de #solutionContainer). textContent: sin HTML.
function setAiWarning(message) {
  if (!aiWarningBanner) return;
  aiWarningBanner.textContent = message ? `⚠️ ${message}` : '';
  aiWarningBanner.classList.toggle('hidden', !message);
}

// Selectores del Modal de Licencia
const licenseModal = document.getElementById('licenseModal');
const licenseInput = document.getElementById('licenseInput');
const activateLicenseBtn = document.getElementById('activateLicenseBtn');
const licenseError = document.getElementById('licenseError');
const licenseBadge = document.getElementById('licenseBadge');

// Modo de resolución (Flash / Pro)
const modeRadios = document.querySelectorAll('input[name="engineMode"]');
const modeHelperText = document.getElementById('modeHelperText');

// Archivos adjuntos
const imageInput = document.getElementById('imageInput');
const imagePreviewContainer = document.getElementById('imagePreviewContainer');
const fileCountBadge = document.getElementById('fileCountBadge');

// Logo academia
const academyLogoInput = document.getElementById('academyLogoInput');
const logoPreviewContainer = document.getElementById('logoPreviewContainer');
const logoPreviewImg = document.getElementById('logoPreviewImg');
const removeLogoBtn = document.getElementById('removeLogoBtn');

// Portada / Datos de academia
const academyNameInput = document.getElementById('academyName');
const academySloganInput = document.getElementById('academySlogan');
const academyCourseInput = document.getElementById('academyCourse');
const coverTitleInput = document.getElementById('coverTitle');
const includeCoverCheckbox = document.getElementById('includeCover');

const educationLevelSelect = document.getElementById('educationLevel');

// Selectores de Modo de Herramienta (Resolver vs Crear Examen)
const tabModeSolve = document.getElementById('tabModeSolve');
const tabModeCreate = document.getElementById('tabModeCreate');
const tabModeCorrect = document.getElementById('tabModeCorrect');
const examConfigContainer = document.getElementById('examConfigContainer');
const correctConfigContainer = document.getElementById('correctConfigContainer');
const examQuestionsCount = document.getElementById('examQuestionsCount');
const examTypeSelect = document.getElementById('examTypeSelect');
const correctionStrictness = document.getElementById('correctionStrictness');
const correctionMaxScore = document.getElementById('correctionMaxScore');
const block3Title = document.getElementById('block3Title');

// Selectores de control de licencia y Modo Pro
const proPlanBadge = document.getElementById('proPlanBadge');
const proLockIcon = document.getElementById('proLockIcon');
const proNoticeBox = document.getElementById('proNoticeBox');
const engineProRadio = document.querySelector('input[name="engineMode"][value="pro"]');
const engineFlashRadio = document.querySelector('input[name="engineMode"][value="flash"]');

const LEVEL_COURSE_SUGGESTIONS = {
  primaria: 'Educación Primaria',
  eso: 'Secundaria (ESO)',
  bachillerato: '2º Bachillerato',
  universidad: 'Grado Universitario'
};

// --------------------------------------------------------------------------
// 2. ESTADO LOCAL
// --------------------------------------------------------------------------
let uploadedFiles = [];          // [{ name, mimeType, base64, previewUrl }]
let lastResolvedMarkdown = sessionStorage.getItem('myaulastudio_last_solution') || null;
let currentAbortController = null;
let currentToolMode = 'solve'; // 'solve' | 'create_exam'

/**
 * Valida si el botón "Resolver" debe habilitarse según el contenido.
 */
function updateResolveButtonState() {
  if (!resolveBtn) return;
  // Si hay una resolución en vuelo, el botón DEBE permanecer bloqueado
  if (currentAbortController) {
    resolveBtn.disabled = true;
    return;
  }
  const hasText = problemInput && problemInput.value.trim().length > 0;
  const hasFiles = uploadedFiles.length > 0;
  
  resolveBtn.disabled = !(hasText || hasFiles);
}

/**
 * Comprime y reescala imágenes en el navegador mediante Canvas antes de enviar.
 * Reduce fotos de móvil (8-15 MB) a ~300 KB manteniendo nitidez matemática.
 * Si el archivo es un PDF, se lee directamente sin alteración.
 */
function processUploadedFile(file) {
  return new Promise((resolve, reject) => {
    // Si es PDF, lectura directa a Base64
    if (file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          base64: reader.result.split(',')[1],
          mimeType: 'application/pdf',
          previewUrl: null
        });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    // Si es imagen, redimensionar y comprimir en memoria con Canvas
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1600; // Resolución óptima para OCR y lectura de fórmulas
        let { width, height } = img;

        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        // Fondo blanco protector para evitar fondos negros en capturas con transparencia
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // JPEG al 82% de calidad (equilibrio perfecto nitidez/peso)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1];

        resolve({
          base64,
          mimeType: 'image/jpeg',
          previewUrl: dataUrl
        });
      };
      img.onerror = () => reject(new Error('No se pudo procesar la imagen para compresión.'));
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Renderiza la lista visual de archivos cargados y actualiza el contador.
 */
function updateFileListUI() {
  const count = uploadedFiles.length;
  const max = APP_CONFIG.MAX_FILES;

  // Adaptación reactiva de la etiqueta y placeholder según el modo y si hay adjuntos
  if (problemLabel && problemInput) {
    if (currentToolMode === 'correct') {
      problemLabel.textContent = (count > 0)
        ? 'Enunciado original o criterios adicionales de corrección (opcional)'
        : 'Enunciado o transcripción de la tarea del alumno';
      problemInput.placeholder = (count > 0)
        ? 'Pega aquí el enunciado si la foto solo muestra el desarrollo del alumno, o déjalo vacío si ya se lee en la imagen...'
        : 'Pega aquí el ejercicio y el desarrollo del alumno para analizarlo y corregirlo...';
    } else if (currentToolMode === 'create_exam') {
      problemLabel.textContent = (count > 0)
        ? 'Directrices o modificaciones sobre el material adjunto (opcional)'
        : 'Tema, contenidos o directrices del examen a crear';
      problemInput.placeholder = (count > 0)
        ? 'Ej: «Crea un examen con la misma estructura y nivel que la foto, pero cambiando números y apartados...»'
        : 'Ej: «Examen de 4 ejercicios de matrices y determinantes de 2º Bachillerato: inversa, discusión con parámetro k y ecuación matricial...»';
    } else {
      if (count > 0) {
        problemLabel.textContent = 'Instrucciones o aclaraciones sobre los archivos (opcional)';
        problemInput.placeholder = 'Ej: «Resuelve solo el ejercicio 3b», «Usa el método de Gauss», o déjalo vacío para resolver todo...';
      } else {
        problemLabel.textContent = 'Enunciado o transcripción';
        problemInput.placeholder = 'Pega aquí el problema o transcribe el texto a resolver...';
      }
    }
  }

  if (fileCountBadge) {
    fileCountBadge.textContent = `${count} / ${max}`;
    if (count === max) {
      fileCountBadge.className = 'text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800';
    } else if (count > 0) {
      fileCountBadge.className = 'text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700';
    } else {
      fileCountBadge.className = 'text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700';
    }
  }

  if (imageInput) {
    imageInput.disabled = (count >= max);
  }

  if (!imagePreviewContainer) return;
  imagePreviewContainer.innerHTML = '';

  if (count === 0) {
    imagePreviewContainer.classList.add('hidden');
    updateResolveButtonState();
    return;
  }

  imagePreviewContainer.classList.remove('hidden');

  uploadedFiles.forEach((file, index) => {
    const card = document.createElement('div');
    card.className = 'flex items-center justify-between gap-2 p-2 border border-slate-200 rounded-lg bg-white shadow-xs';

    const info = document.createElement('div');
    info.className = 'flex items-center gap-2 overflow-hidden flex-1';

    // Blindaje contra inyecciones XSS en el nombre y vista previa del archivo
    const safeName = PdfExporter.escapeHtml(file.name);

    if (file.mimeType === 'application/pdf') {
      info.innerHTML = `
        <span class="w-8 h-8 bg-red-100 text-red-600 font-bold rounded flex items-center justify-center text-xs shrink-0">PDF</span>
        <span class="text-xs text-slate-700 truncate font-medium" title="${safeName}">${safeName}</span>
      `;
    } else {
      const safePreview = (file.previewUrl && file.previewUrl.startsWith('data:image/'))
        ? PdfExporter.escapeHtml(file.previewUrl)
        : '';
      info.innerHTML = `
        <img src="${safePreview}" class="w-8 h-8 rounded object-cover border border-slate-200 shrink-0" alt="Vista previa">
        <span class="text-xs text-slate-700 truncate font-medium" title="${safeName}">${safeName}</span>
      `;
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'text-xs text-slate-400 hover:text-red-600 font-bold px-2 py-1 transition-colors';
    deleteBtn.textContent = '✕';
    deleteBtn.title = 'Eliminar archivo';
    deleteBtn.onclick = () => {
      uploadedFiles.splice(index, 1);
      updateFileListUI();
    };

    card.appendChild(info);
    card.appendChild(deleteBtn);
    imagePreviewContainer.appendChild(card);
  });

  updateResolveButtonState();
}

/**
 * Actualiza el badge de licencia en la cabecera y adapta los controles de la UI.
 */
function updateLicenseBadge() {
  const licenseBadge = document.getElementById('licenseBadge');
  if (!licenseBadge) return;

  const savedKey = localStorage.getItem(APP_CONFIG.STORAGE_LICENSE_KEY);

  const engineProRadio = document.querySelector('input[name="engineMode"][value="pro"]');
  const engineFlashRadio = document.querySelector('input[name="engineMode"][value="flash"]');
  const engineProLabel = document.getElementById('engineProLabel');
  const proPlanBadge = document.getElementById('proPlanBadge');
  const proLockIcon = document.getElementById('proLockIcon');
  const proNoticeBox = document.getElementById('proNoticeBox');

  // Si no hay licencia o es DEMO, tratamos el modo Pro como bloqueado
  const isDemo = !savedKey || savedKey.toUpperCase().includes('DEMO');

  if (!savedKey) {
    licenseBadge.classList.remove('hidden');
    licenseBadge.className = 'text-[10px] bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 px-2 py-1 rounded-md text-red-100 font-medium transition-colors';
    licenseBadge.innerHTML = '⚠️ Sin Licencia';
  } else if (isDemo) {
    const maxUsage = APP_CONFIG.TRIAL_MAX_USAGE || 15;
    const currentUsage = parseInt(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount) || '0', 10);
    const left = Math.max(0, maxUsage - currentUsage);

    const badgeColor = left <= 3
      ? 'bg-amber-500/30 hover:bg-amber-500/40 border-amber-400/50 text-amber-100'
      : 'bg-white/10 hover:bg-white/20 border-white/20 text-white';

    licenseBadge.classList.remove('hidden');
    licenseBadge.className = `text-[10px] border px-2 py-1 rounded-md font-medium transition-colors ${badgeColor}`;
    licenseBadge.innerHTML = `🛡️ Demo: ${left} de ${maxUsage} usos`;
    licenseBadge.title = `Has consumido ${currentUsage} de tus ${maxUsage} resoluciones de prueba. Haz clic para gestionar tu licencia.`;
  } else {
    licenseBadge.classList.remove('hidden');
    licenseBadge.className = 'text-[10px] bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 px-2 py-1 rounded-md text-emerald-100 font-medium transition-colors';
    licenseBadge.innerHTML = '✨ Plan Centro';
    licenseBadge.title = 'Licencia de centro docente activa e ilimitada.';
  }

  // --------------------------------------------------------------------------
  // CANDADO ESTRICTO EN MODO PRO SEGÚN EL TIPO DE LICENCIA
  // --------------------------------------------------------------------------
  if (isDemo) {
    // 1. Bloqueo físico del radio button
    if (engineProRadio) {
      engineProRadio.disabled = true;
    }
    // 2. Si estaba marcado Pro, forzar regreso a Flash
    if (engineFlashRadio) {
      engineFlashRadio.checked = true;
    }
    // 3. Estilo visual de deshabilitado y mensaje flotante (Tooltip)
    if (engineProLabel) {
      engineProLabel.classList.add('opacity-40', 'cursor-not-allowed');
      engineProLabel.classList.remove('cursor-pointer');
      engineProLabel.title = '🔒 Bloqueado: El Modo Profundo (Pro) está reservado para la suscripción Plan Centro. Tu prueba exprime el motor Flash al 100%.';
    }
    // 4. Mostrar distintivos de candado
    if (proPlanBadge) proPlanBadge.classList.remove('hidden');
    if (proLockIcon) proLockIcon.classList.remove('hidden');
  } else {
    // Es Licencia VIP / Centro: Desbloquear Pro al 100%
    if (engineProRadio) {
      engineProRadio.disabled = false;
    }
    if (engineProLabel) {
      engineProLabel.classList.remove('opacity-40', 'cursor-not-allowed');
      engineProLabel.classList.add('cursor-pointer');
      engineProLabel.title = 'Razonamiento deductivo avanzado (~15-20 s) con Gemini 3.1 Pro para problemas de alta complejidad.';
    }
    if (proPlanBadge) proPlanBadge.classList.add('hidden');
    if (proLockIcon) proLockIcon.classList.add('hidden');
    if (proNoticeBox) proNoticeBox.classList.add('hidden');
  }
}

// --------------------------------------------------------------------------
// 3. PERSISTENCIA EN LOCALSTORAGE Y MODAL DE LICENCIA
// --------------------------------------------------------------------------
/**
 * Capa de inicialización y control de versiones de almacenamiento local.
 * Garantiza retrocompatibilidad y saneado preventivo ante cambios de esquema.
 */
function initStorageMigration() {
  try {
    const currentVersionStr = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.schemaVersion);
    const currentVersion = currentVersionStr ? parseInt(currentVersionStr, 10) : 0;
    const targetVersion = APP_CONFIG.STORAGE_SCHEMA_VERSION || 1;

    if (currentVersion < targetVersion) {
      console.info(`[Storage] Migrando esquema local de v${currentVersion} a v${targetVersion}...`);

      if (currentVersion === 0) {
        localStorage.removeItem('edtech_trial_start');
        localStorage.removeItem('myaulastudio_last_solution_local');
      }

      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.schemaVersion, targetVersion.toString());
      console.info(`[Storage] Esquema local actualizado a v${targetVersion} con éxito.`);
    }
  } catch (err) {
    console.warn('[Storage] No se pudo verificar o migrar la versión de almacenamiento:', err);
  }
}

function loadSavedPreferences() {
  if (academyNameInput) academyNameInput.value = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.academyName) || '';
  if (academySloganInput) academySloganInput.value = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.academySlogan) || '';
  if (academyCourseInput) academyCourseInput.value = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.academyCourse) || '';
  if (coverTitleInput) coverTitleInput.value = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.coverTitle) || '';

  // Carga de logo persistente
  const logoKey = APP_CONFIG.STORAGE_KEYS?.academyLogo || 'edtech_academy_logo';
  const savedLogo = localStorage.getItem(logoKey);
  updateLogoUI(savedLogo);
}

function updateLogoUI(logoBase64) {
  if (!logoPreviewContainer || !logoPreviewImg || !removeLogoBtn) return;
  if (logoBase64) {
    logoPreviewImg.src = logoBase64;
    logoPreviewContainer.classList.remove('hidden');
    removeLogoBtn.classList.remove('hidden');
  } else {
    logoPreviewImg.src = '';
    logoPreviewContainer.classList.add('hidden');
    removeLogoBtn.classList.add('hidden');
    if (academyLogoInput) academyLogoInput.value = '';
  }
}

function saveAcademyPreferences() {
  if (academyNameInput) localStorage.setItem(APP_CONFIG.STORAGE_KEYS.academyName, academyNameInput.value.trim());
  if (academySloganInput) localStorage.setItem(APP_CONFIG.STORAGE_KEYS.academySlogan, academySloganInput.value.trim());
  if (academyCourseInput) localStorage.setItem(APP_CONFIG.STORAGE_KEYS.academyCourse, academyCourseInput.value.trim());
  if (coverTitleInput) localStorage.setItem(APP_CONFIG.STORAGE_KEYS.coverTitle, coverTitleInput.value.trim());
}

/**
 * Control visual seguro del Modal (inmune a conflictos CSS)
 */
function openLicenseModal() {
  if (!licenseModal) return;
  licenseModal.classList.remove('hidden');
  licenseModal.style.display = 'flex';
}

function closeLicenseModal() {
  if (!licenseModal) return;
  licenseModal.classList.add('hidden');
  licenseModal.style.display = 'none';
}

/**
 * Comprueba el estado de la licencia o periodo de prueba.
 * @returns {boolean} true si tiene permiso para resolver, false si está bloqueado.
 */
function checkLicenseStatus(showAlert = false) {
  const licenseKey = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.licenseKey);

  // Caso 1: No hay clave introducida -> Abrir modal
  if (!licenseKey) {
    if (licenseBadge) licenseBadge.classList.add('hidden');
    openLicenseModal();
    return false;
  }

  // Caso 2: Es una clave de prueba (prefijos DEMO- o TRIAL-)
  const isDemo = licenseKey.startsWith('DEMO-') || licenseKey.startsWith('TRIAL-');

  if (isDemo) {
    const usageCount = parseInt(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount) || '0', 10);
    const maxUsage = APP_CONFIG.TRIAL_MAX_USAGE || 15;
    const usageLeft = Math.max(0, maxUsage - usageCount);

    if (usageCount >= maxUsage) {
      if (licenseBadge) {
        licenseBadge.classList.remove('hidden');
        licenseBadge.className = 'text-[10px] bg-red-500/80 border border-red-300 px-2 py-1 rounded-md text-white font-semibold cursor-pointer';
        licenseBadge.textContent = 'Prueba Agotada (0/15)';
      }
      openLicenseModal();
      if (showAlert) {
        alert(`Has alcanzado el límite de ${maxUsage} resoluciones de prueba de esta clave. Contacta para suscribirte.`);
      }
      return false;
    }

    closeLicenseModal();
    if (licenseBadge) {
      licenseBadge.classList.remove('hidden');
      licenseBadge.className = 'text-[10px] bg-emerald-500/80 hover:bg-emerald-600 border border-emerald-300 px-2.5 py-1 rounded-md text-white font-medium cursor-pointer transition-colors';
      licenseBadge.textContent = `Prueba: ${usageLeft}/${maxUsage} usos`;
      licenseBadge.title = 'Haz clic para cambiar o ver la clave';
    }
    return true;
  }

  // Caso 3: Licencia de centro completa / vitalicia -> Ilimitada
  closeLicenseModal();
  if (licenseBadge) {
    licenseBadge.classList.remove('hidden');
    licenseBadge.className = 'text-[10px] bg-indigo-500/60 hover:bg-indigo-500 border border-indigo-300/40 px-2.5 py-1 rounded-md text-white font-medium cursor-pointer transition-colors';
    licenseBadge.textContent = '✓ Licencia Activa';
    licenseBadge.title = 'Haz clic para ver o cambiar la clave';
  }
  return true;
}

// --------------------------------------------------------------------------
// 4. PREVISUALIZACIÓN REACTIVA EN TIEMPO REAL
// --------------------------------------------------------------------------
function renderCurrentView() {
  if (!solutionContainer) return;

  const includeCover = includeCoverCheckbox ? includeCoverCheckbox.checked : true;
  const subjectName = subjectSelect ? subjectSelect.options[subjectSelect.selectedIndex].text : '';

  const logoKey = APP_CONFIG.STORAGE_KEYS?.academyLogo || 'edtech_academy_logo';
  const savedLogo = localStorage.getItem(logoKey) || '';

  const coverHtml = PdfExporter.generateCoverHtml({
    includeCover: includeCover,
    academyName: academyNameInput?.value.trim(),
    academySlogan: academySloganInput?.value.trim(),
    academyCourse: academyCourseInput?.value.trim(),
    subjectName: subjectName,
    subject: subjectSelect ? subjectSelect.value : 'math',
    academyLogo: savedLogo,
    coverTitle: coverTitleInput?.value.trim()
  });

  // Caso A: Ya hay una solución resuelta
  if (lastResolvedMarkdown) {
    MarkdownMathRenderer.renderDocument(solutionContainer, lastResolvedMarkdown, coverHtml);
    if (newExerciseBtn) newExerciseBtn.classList.remove('hidden');
    if (downloadStudentPdfBtn) downloadStudentPdfBtn.classList.remove('hidden');
    if (downloadTeacherPdfBtn) downloadTeacherPdfBtn.classList.remove('hidden');
    return;
  }

  // Caso B: Estado inicial (antes de pulsar "Resolver")
  if (newExerciseBtn) newExerciseBtn.classList.add('hidden');
  if (downloadStudentPdfBtn) downloadStudentPdfBtn.classList.add('hidden');
  if (downloadTeacherPdfBtn) downloadTeacherPdfBtn.classList.add('hidden');

  if (includeCover) {
    solutionContainer.innerHTML = `
      ${coverHtml}
      <div class="mt-4 p-5 text-center text-xs text-slate-400 border border-dashed border-slate-300 rounded-xl bg-white/70">
        <p class="font-semibold text-slate-600 mb-1">👀 Vista Previa de la Portada en Tiempo Real</p>
        <p>Escribe tu problema a la izquierda o adjunta fotos/PDFs y pulsa <strong>«Resolver Ejercicio»</strong> para generar los enunciados y soluciones.</p>
      </div>
    `;
  } else {
    solutionContainer.innerHTML = `
      <div class="flex flex-col items-center justify-center h-80 text-center p-6 text-slate-400">
        <div class="w-12 h-12 rounded-full bg-slate-200/60 flex items-center justify-center text-xl mb-3">📄</div>
        <p class="text-sm font-semibold text-slate-600">Portada desactivada</p>
        <p class="text-xs text-slate-400 mt-1 max-w-sm leading-relaxed">
          Los ejercicios y soluciones se maquetarán directamente a partir de la primera página sin portada editorial.
        </p>
      </div>
    `;
  }
}

// --------------------------------------------------------------------------
// 5. MANEJADORES DE EVENTOS REACTIVOS
// --------------------------------------------------------------------------

// Reacción en tiempo real al escribir en los datos de la portada
[academyNameInput, academySloganInput, academyCourseInput, coverTitleInput].forEach(el => {
  if (el) {
    el.addEventListener('input', () => {
      saveAcademyPreferences();
      renderCurrentView();
    });
  }
});

// Reacción al marcar / desmarcar la portada
if (includeCoverCheckbox) {
  includeCoverCheckbox.addEventListener('change', () => {
    renderCurrentView();
  });
}

// Reacción al cambiar la materia
if (subjectSelect) {
  subjectSelect.addEventListener('change', () => {
    renderCurrentView();
  });
}

// Reacción al cambiar el nivel educativo (auto-rellenado con edición libre)
if (educationLevelSelect && academyCourseInput) {
  educationLevelSelect.addEventListener('change', (e) => {
    const suggested = LEVEL_COURSE_SUGGESTIONS[e.target.value];
    if (suggested) {
      academyCourseInput.value = suggested;
      saveAcademyPreferences();
      renderCurrentView();
    }
  });
}

// Validación reactiva del campo de enunciado
if (problemInput) {
  ['input', 'change', 'keyup', 'paste'].forEach(evt => {
    problemInput.addEventListener(evt, () => setTimeout(updateResolveButtonState, 0));
  });
}

// Subida de archivos
if (imageInput) {
  imageInput.addEventListener('change', async (e) => {
    const selected = Array.from(e.target.files);
    if (!selected.length) return;

    const availableSlots = APP_CONFIG.MAX_FILES - uploadedFiles.length;

    if (availableSlots <= 0) {
      alert(`Has alcanzado el límite máximo de ${APP_CONFIG.MAX_FILES} archivos.`);
      imageInput.value = '';
      return;
    }

    if (selected.length > availableSlots) {
      alert(`Solo puedes añadir ${availableSlots} archivo(s) más. Límite: ${APP_CONFIG.MAX_FILES}.`);
      imageInput.value = '';
      return;
    }

    for (const file of selected) {
      try {
        const processed = await processUploadedFile(file);
        uploadedFiles.push({
          name: file.name,
          mimeType: processed.mimeType,
          base64: processed.base64,
          previewUrl: processed.previewUrl
        });
      } catch (err) {
        console.error('Error al procesar el archivo:', err);
      }
    }

    imageInput.value = '';
    updateFileListUI();
  });
}

// Captura global de imágenes pegadas desde el portapapeles (Ctrl + V / Cmd + V)
window.addEventListener('paste', async (e) => {
  if (!e.clipboardData || !e.clipboardData.items) return;

  const items = Array.from(e.clipboardData.items);
  const imageItems = items.filter(item => item.type && item.type.startsWith('image/'));

  // Si no se está pegando ninguna imagen (ej: es texto para el problema), dejamos actuar al navegador
  if (imageItems.length === 0) return;

  const availableSlots = APP_CONFIG.MAX_FILES - uploadedFiles.length;

  if (availableSlots <= 0) {
    alert(`Has alcanzado el límite máximo de ${APP_CONFIG.MAX_FILES} archivos.`);
    e.preventDefault();
    return;
  }

  // Prevenimos comportamiento por defecto para no volcar datos binarios en inputs de texto
  e.preventDefault();

  if (imageItems.length > availableSlots) {
    alert(`Solo puedes añadir ${availableSlots} imagen(es) más. Límite: ${APP_CONFIG.MAX_FILES}.`);
  }

  const itemsToProcess = imageItems.slice(0, availableSlots);

  for (const item of itemsToProcess) {
    const file = item.getAsFile();
    if (!file) continue;

    const timestamp = new Date().toLocaleTimeString('es-ES', { hour12: false }).replace(/:/g, '');
    const filename = `Captura_${timestamp}.png`;

    try {
      // Usamos el compresor oficial del proyecto
      const processed = await processUploadedFile(file);
      uploadedFiles.push({
        name: filename,
        mimeType: processed.mimeType,
        base64: processed.base64,
        previewUrl: processed.previewUrl
      });
    } catch (err) {
      console.error('Error al procesar imagen del portapapeles:', err);
    }
  }

  updateFileListUI();
});

// Selector de velocidad Flash / Pro
modeRadios.forEach(radio => {
  radio.addEventListener('change', (e) => {
    if (!modeHelperText) return;
    if (e.target.value === 'flash') {
      modeHelperText.textContent = 'Resolución instantánea (~3 s). Ideal para ESO, Bachillerato y Selectividad.';
      modeHelperText.className = 'text-[11px] text-slate-400 mt-1 leading-tight';
    } else {
      modeHelperText.textContent = 'Análisis extendido (~15-20 s). Para problemas abstractos, teoremas u olimpiadas.';
      modeHelperText.className = 'text-[11px] text-indigo-700 mt-1 leading-tight font-medium';
    }
  });
});

// Manejador para reiniciar el lienzo y preparar un nuevo ejercicio
if (newExerciseBtn) {
  newExerciseBtn.addEventListener('click', () => {
    // 1. Limpiar estado de la solución en memoria y en sessionStorage
    lastResolvedMarkdown = null;
    sessionStorage.removeItem('myaulastudio_last_solution');
    setAiWarning(null);

    // 2. Limpiar texto de entrada y archivos adjuntos
    if (problemInput) problemInput.value = '';
    uploadedFiles = [];
    updateFileListUI();

    // 3. Restaurar la vista previa limpia de la portada y actualizar botón Resolver
    renderCurrentView();
    updateResolveButtonState();
  });
}

// Manejadores de Impresión Dual (Versión Alumno vs Versión Profesor)
// Lectura ÚNICA y en el momento del clic de los datos del formulario.
function getPrintMeta() {
  return {
    subjectName: subjectSelect ? subjectSelect.options[subjectSelect.selectedIndex].text : '',
    academyName: academyNameInput ? academyNameInput.value.trim() : '',
    academyCourse: academyCourseInput ? academyCourseInput.value.trim() : '',
    academyLogo: localStorage.getItem(APP_CONFIG.STORAGE_KEYS?.academyLogo || 'edtech_academy_logo') || '',
    coverTitle: coverTitleInput ? coverTitleInput.value.trim() : ''
  };
}

// También cubre Ctrl+P / menú del navegador (evento beforeprint)
PdfExporter.setMetaProvider(getPrintMeta);

if (downloadStudentPdfBtn) {
  downloadStudentPdfBtn.addEventListener('click', (e) => {
    if (e && e.preventDefault) e.preventDefault();
    PdfExporter.triggerPrint('student', getPrintMeta());
  });
}

if (downloadTeacherPdfBtn) {
  downloadTeacherPdfBtn.addEventListener('click', (e) => {
    if (e && e.preventDefault) e.preventDefault();
    PdfExporter.triggerPrint('teacher', getPrintMeta());
  });
}

// Abrir modal al pulsar en el badge del header
if (licenseBadge) {
  licenseBadge.addEventListener('click', () => {
    openLicenseModal();
    if (licenseInput) {
      const current = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.licenseKey);
      licenseInput.value = current || '';
    }
  });
}

// Botón Activar Licencia
if (activateLicenseBtn) {
  activateLicenseBtn.addEventListener('click', () => {
    const key = licenseInput ? licenseInput.value.trim() : '';
    if (!key) {
      if (licenseError) licenseError.classList.remove('hidden');
      return;
    }
    if (licenseError) licenseError.classList.add('hidden');

    const previousKey = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.licenseKey);
    // Si cambia de clave demo, reinicia el contador local para consultar al Worker de cero
    if (previousKey !== key) {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount, '0');
    }

    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.licenseKey, key);
    updateLicenseBadge();
    closeLicenseModal();
    checkLicenseStatus();
  });
}

// Botón Cerrar sesión / Desvincular Licencia
const logoutLicenseBtn = document.getElementById('logoutLicenseBtn');
if (logoutLicenseBtn) {
  logoutLicenseBtn.addEventListener('click', () => {
    // 1. Borra la licencia y los usos de este ordenador
    localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.licenseKey);
    localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount);
    
    // 2. Limpia el campo de texto
    if (licenseInput) licenseInput.value = '';
    
    // 3. Cierra el modal y actualiza el distintivo
    closeLicenseModal();
    checkLicenseStatus();
  });
}

// Manejador para cargar logotipo en Base64
if (academyLogoInput) {
  academyLogoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert('El logotipo no debe superar los 2 MB.');
      academyLogoInput.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target.result;
      const logoKey = APP_CONFIG.STORAGE_KEYS?.academyLogo || 'edtech_academy_logo';
      // TAREA 2.2: Guardado defensivo contra desbordamiento de cuota (5 MB)
      try {
        localStorage.setItem(logoKey, base64);
      } catch (storageError) {
        const isQuotaExceeded = 
          storageError.name === 'QuotaExceededError' || 
          storageError.name === 'NS_ERROR_DOM_QUOTA_REACHED' || 
          storageError.code === 22;

        if (isQuotaExceeded) {
          console.warn('[Storage] La imagen del logo supera la cuota disponible de localStorage.');
          alert(
            '⚠️ Aviso sobre el Logotipo:\n\n' +
            'La imagen seleccionada supera el límite de memoria del navegador (5 MB).\n\n' +
            'Se mostrará e imprimirá durante esta sesión, pero no quedará guardada al cerrar el navegador. Para conservarla permanentemente, te recomendamos usar un archivo más ligero o SVG.'
          );
        } else {
          console.error('[Storage] Error al persistir el logotipo:', storageError);
        }
      }
      updateLogoUI(base64);
      renderCurrentView();
    };
    reader.readAsDataURL(file);
  });
}

// Botón para eliminar logotipo y restaurar el icono escolar por defecto
if (removeLogoBtn) {
  removeLogoBtn.addEventListener('click', () => {
    const logoKey = APP_CONFIG.STORAGE_KEYS?.academyLogo || 'edtech_academy_logo';
    localStorage.removeItem(logoKey);
    updateLogoUI(null);
    renderCurrentView();
  });
}

// Manejador para alternar entre Modo Resolver, Crear Examen y Corregir
function setToolMode(mode) {
  currentToolMode = mode;

  const activeClass = 'py-2 px-2 sm:px-3 rounded-lg bg-white text-indigo-700 font-semibold shadow-xs transition-all flex items-center justify-center gap-1';
  const inactiveClass = 'py-2 px-2 sm:px-3 rounded-lg text-slate-600 hover:text-slate-900 transition-all flex items-center justify-center gap-1';

  // Reset de estilos de tabs
  if (tabModeSolve) tabModeSolve.className = (mode === 'solve') ? activeClass : inactiveClass;
  if (tabModeCreate) tabModeCreate.className = (mode === 'create_exam') ? activeClass : inactiveClass;
  if (tabModeCorrect) tabModeCorrect.className = (mode === 'correct') ? activeClass : inactiveClass;

  // Visibilidad de paneles auxiliares
  if (examConfigContainer) examConfigContainer.classList.toggle('hidden', mode !== 'create_exam');
  if (correctConfigContainer) correctConfigContainer.classList.toggle('hidden', mode !== 'correct');

  // Textos adaptados
  if (mode === 'correct') {
    if (block3Title) block3Title.innerHTML = '<span>🔍</span> 3. Corregir Tarea / Examen';
    if (resolveBtn) resolveBtn.textContent = '🔍 Corregir Ejercicio';
  } else if (mode === 'create_exam') {
    if (block3Title) block3Title.innerHTML = '<span>📝</span> 3. Crear Examen / Ficha';
    if (resolveBtn) resolveBtn.textContent = '✨ Generar Examen';
  } else {
    if (block3Title) block3Title.innerHTML = '<span>✍️</span> 3. Resolver Ejercicio';
    if (resolveBtn) resolveBtn.textContent = 'Resolver Ejercicio';
  }

  updateFileListUI();
  updateResolveButtonState();
}

if (tabModeSolve) tabModeSolve.addEventListener('click', () => setToolMode('solve'));
if (tabModeCreate) tabModeCreate.addEventListener('click', () => setToolMode('create_exam'));
if (tabModeCorrect) tabModeCorrect.addEventListener('click', () => setToolMode('correct')); // <-- NUEVO

// Listener reactivo al cambiar entre Modo Rápido (Flash) y Modo Profundo (Pro).
// Se registra una sola vez al cargar (antes vivía dentro de setToolMode y se duplicaba).
document.querySelectorAll('input[name="engineMode"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    const savedKey = localStorage.getItem(APP_CONFIG.STORAGE_LICENSE_KEY) || '';
    const isDemo = savedKey.toUpperCase().includes('DEMO');
    const proNoticeBox = document.getElementById('proNoticeBox');
    const modeHelperText = document.getElementById('modeHelperText');

    if (e.target.value === 'pro') {
      if (isDemo) {
        if (proNoticeBox) proNoticeBox.classList.remove('hidden');
        if (modeHelperText) {
          modeHelperText.textContent = 'Procesamiento profundo con Gemini 3.1 Pro (Función exclusiva de suscripción de Centro).';
        }
      } else {
        if (proNoticeBox) proNoticeBox.classList.add('hidden');
        if (modeHelperText) {
          modeHelperText.textContent = 'Razonamiento deductivo avanzado (~15-20 s) para demostraciones complejas.';
        }
      }
    } else {
      if (proNoticeBox) proNoticeBox.classList.add('hidden');
      if (modeHelperText) {
        modeHelperText.textContent = 'Resolución instantánea (~3 s). Motor activo al 100% de potencia para tu prueba.';
      }
    }
  });
});

// Si un usuario Demo intenta hacer clic en el Modo Pro bloqueado
const engineProLabel = document.getElementById('engineProLabel');
if (engineProLabel) {
  engineProLabel.addEventListener('click', (e) => {
    const savedKey = localStorage.getItem(APP_CONFIG.STORAGE_LICENSE_KEY) || '';
    const isDemo = !savedKey || savedKey.toUpperCase().includes('DEMO');

    if (isDemo) {
      e.preventDefault();
      const flashRadio = document.querySelector('input[name="engineMode"][value="flash"]');
      if (flashRadio) flashRadio.checked = true;

      const proNoticeBox = document.getElementById('proNoticeBox');
      if (proNoticeBox) {
        proNoticeBox.classList.remove('hidden');
      }
    }
  });
}

// --------------------------------------------------------------------------
// 6. FLUJO PRINCIPAL: RESOLVER EJERCICIO
// --------------------------------------------------------------------------
if (resolveBtn) {
  resolveBtn.addEventListener('click', async () => {
    // Si ya hay una resolución en marcha, ignoramos cualquier clic secundario
    if (currentAbortController) return;

    if (!checkLicenseStatus(true)) return;

    // ------------------------------------------------------------------------
    // Control preventivo de conectividad Offline
    // ------------------------------------------------------------------------
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      solutionContainer.innerHTML = `
        <div class="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-sm flex items-start gap-3">
          <span class="text-xl">📡</span>
          <div>
            <strong>Sin conexión a Internet:</strong>
            <p class="mt-1 text-xs text-amber-700 leading-relaxed">
              No se detecta conexión activa en este equipo. Por favor, comprueba tu Wi-Fi o datos para poder procesar el ejercicio con la IA.
            </p>
          </div>
        </div>
      `;
      return;
    }

    const subject = subjectSelect ? subjectSelect.value : 'math';
    const problem = problemInput ? problemInput.value.trim() : '';
    const engineMode = document.querySelector('input[name="engineMode"]:checked')?.value || 'flash';

    if (!problem && uploadedFiles.length === 0) {
      alert('Debes escribir un problema o adjuntar al menos un archivo.');
      return;
    }

    // 1. Instanciamos el AbortController para esta petición
    currentAbortController = new AbortController();

    // 2. Bloqueo visual e interactivo inmediato del botón
    resolveBtn.disabled = true;
    const originalBtnText = resolveBtn.innerHTML;
    resolveBtn.innerHTML = `
      <div class="flex items-center justify-center gap-2">
        <span class="inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
        <span>Resolviendo...</span>
      </div>
    `;

    if (downloadStudentPdfBtn) downloadStudentPdfBtn.classList.add('hidden');
    if (downloadTeacherPdfBtn) downloadTeacherPdfBtn.classList.add('hidden');
    if (newExerciseBtn) newExerciseBtn.classList.add('hidden');
    setAiWarning(null);

    const loaderSubtext = APP_CONFIG.MOCK_MODE
      ? '🔧 Modo Simulación (Coste 0) activado...'
      : currentToolMode === 'correct'
        ? 'Analizando desarrollo manuscrito y evaluando paso a paso...'
        : currentToolMode === 'create_exam'
          ? 'Diseñando prueba pedagógica, baremo y solucionario...'
          : engineMode === 'pro'
            ? 'Razonando paso a paso con rigor analítico profundo...'
            : 'Resolviendo ejercicio y maquetando gráficos paso a paso...';

    // 3. UI de carga con temporizador y BOTÓN DE CANCELAR
    solutionContainer.innerHTML = `
      <div class="flex flex-col items-center justify-center h-80 gap-3 text-indigo-600">
        <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600"></div>
        <p class="text-sm font-semibold text-center">${loaderSubtext}</p>
        <div class="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 border border-indigo-100 rounded-full">
          <span class="inline-block w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></span>
          <span id="loadingTimer" class="text-xs font-mono font-bold text-indigo-700">Tiempo: 0 s</span>
        </div>
        <p class="text-xs text-slate-400">Procesando ${uploadedFiles.length > 0 ? uploadedFiles.length + ' archivo(s)' : 'texto'}</p>
        
        <!-- Botón para cancelar la petición en vuelo -->
        <button 
          id="cancelResolveBtn" 
          type="button" 
          class="mt-2 text-xs font-semibold px-3.5 py-1.5 bg-white hover:bg-red-50 text-red-600 border border-red-200 hover:border-red-300 rounded-lg shadow-xs transition-colors flex items-center gap-1.5">
          <span>🛑</span> Cancelar resolución
        </button>
      </div>
    `;

    // Conectar el botón de cancelación
    const cancelResolveBtn = document.getElementById('cancelResolveBtn');
    if (cancelResolveBtn) {
      cancelResolveBtn.addEventListener('click', () => {
        if (currentAbortController) {
          currentAbortController.abort();
        }
      });
    }

    // Cronómetro en vivo
    let elapsedSeconds = 0;
    const intervalTimer = setInterval(() => {
      elapsedSeconds++;
      const timerDisplay = document.getElementById('loadingTimer');
      if (timerDisplay) {
        timerDisplay.textContent = `Tiempo: ${elapsedSeconds} s`;
      }
    }, 1000);

    try {
      const level = educationLevelSelect ? educationLevelSelect.value : 'bachillerato';
      
      // Selección dinámica de prompt según la herramienta activa
      let systemPrompt;
      if (currentToolMode === 'correct') {
        const strictness = correctionStrictness ? correctionStrictness.value : 'standard';
        const maxScore = correctionMaxScore ? correctionMaxScore.value : '10';
        systemPrompt = getCorrectionPrompt(subject, level, strictness, maxScore);
      } else if (currentToolMode === 'create_exam') {
        const qCount = examQuestionsCount ? examQuestionsCount.value : 4;
        const eType = examTypeSelect ? examTypeSelect.value : 'exam';
        systemPrompt = getExamCreatorPrompt(subject, level, eType, qCount);
      } else {
        systemPrompt = getSystemPrompt(subject, level);
      }

      // Petición a la API con la señal de cancelación
      const rawMarkdown = await ApiClient.resolveExercise({
        provider: 'gemini',
        apiKey: '',
        systemPrompt,
        userMessage: problem,
        files: uploadedFiles,
        engineMode,
        subject,
        signal: currentAbortController.signal // <-- Pasamos el signal
      });

      // Aviso no fatal (p. ej. respuesta cortada): banner fuera del documento
      setAiWarning(ApiClient.lastWarning);

      // Guardamos en memoria y en sessionStorage
      lastResolvedMarkdown = rawMarkdown;
      sessionStorage.setItem('myaulastudio_last_solution', rawMarkdown);

      // Renderizamos la vista combinada
      renderCurrentView();

      // Si está en MOCK_MODE, simula el descuento localmente
      if (APP_CONFIG.MOCK_MODE) {
        const currentKey = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.licenseKey);
        const isDemo = currentKey && (currentKey.startsWith('DEMO-') || currentKey.startsWith('TRIAL-'));
        if (isDemo) {
          const count = parseInt(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount) || '0', 10);
          localStorage.setItem(APP_CONFIG.STORAGE_KEYS.trialUsageCount, (count + 1).toString());
        }
      }

      // Refresca el estado de la licencia y el contador
      checkLicenseStatus();

      // Limpieza automática de fotos/PDFs adjuntos tras resolver
      uploadedFiles = [];
      updateFileListUI();

    } catch (error) {
      // Si el usuario canceló deliberadamente, no mostramos un error rojo
      if (error.name === 'AbortError') {
        console.info('Resolución cancelada por el usuario.');
        renderCurrentView();
        return;
      }

      console.error('Error al resolver ejercicio:', error);
      const errorText = error.message || '';
      const safeErrorMsg = (typeof PdfExporter !== 'undefined' && PdfExporter.escapeHtml)
        ? PdfExporter.escapeHtml(errorText)
        : errorText;

      // Detección de sobrecarga / saturación HTTP 503 de Google Gemini
      const isOverloaded = errorText.toLowerCase().includes('saturados') || 
                           errorText.includes('503') || 
                           errorText.toLowerCase().includes('overloaded');

      if (isOverloaded) {
        let retrySeconds = 5;
        solutionContainer.innerHTML = `
          <div class="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-sm space-y-2">
            <div class="flex items-center gap-2">
              <span class="text-lg">⏳</span>
              <strong>Servidores de Google momentáneamente saturados:</strong>
            </div>
            <p class="text-xs text-amber-700 leading-relaxed">
              Hay un pico de tráfico en la infraestructura gratuita de Google. En unos segundos se liberará el canal de procesamiento.
            </p>
            <div class="pt-1 flex items-center justify-between">
              <span id="retryCountdownText" class="text-xs font-mono font-bold text-amber-900 bg-amber-100/80 px-2.5 py-1 rounded-md">
                Reintento disponible en: ${retrySeconds} s
              </span>
              <button 
                id="instantRetryBtn" 
                type="button" 
                disabled 
                class="text-xs font-medium px-3 py-1 bg-amber-200/60 text-amber-700 rounded-lg cursor-not-allowed transition-all">
                Reintentar ahora
              </button>
            </div>
          </div>
        `;

        const countdownInterval = setInterval(() => {
          retrySeconds--;
          const countdownEl = document.getElementById('retryCountdownText');
          const retryBtnEl = document.getElementById('instantRetryBtn');

          if (countdownEl && retrySeconds > 0) {
            countdownEl.textContent = `Reintento disponible en: ${retrySeconds} s`;
          } else if (countdownEl && retrySeconds <= 0) {
            clearInterval(countdownInterval);
            countdownEl.textContent = '✅ Canal despejado';
            countdownEl.className = 'text-xs font-mono font-bold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-md';

            if (retryBtnEl) {
              retryBtnEl.disabled = false;
              retryBtnEl.className = 'text-xs font-bold px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-xs cursor-pointer transition-all animate-pulse';
              retryBtnEl.addEventListener('click', () => {
                if (resolveBtn) resolveBtn.click();
              }, { once: true });
            }
          }
        }, 1000);

      } else {
        // Error estándar no relacionado con sobrecarga
        solutionContainer.innerHTML = `
          <div class="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
            <strong>Error al generar la resolución:</strong>
            <p class="mt-1">${safeErrorMsg}</p>
          </div>
        `;
      }
    } finally {
      clearInterval(intervalTimer);
      currentAbortController = null;
      resolveBtn.innerHTML = originalBtnText || 'Resolver Ejercicio';
      updateResolveButtonState();
    }
  });
}

// --------------------------------------------------------------------------
// 7. INICIALIZACIÓN
// --------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  initStorageMigration();
  loadSavedPreferences();
  renderCurrentView();
  updateResolveButtonState();
  checkLicenseStatus();
  setupContactLinks();
  updateLicenseBadge();
});

/**
 * Configura los enlaces de WhatsApp y Email leyendo los datos de APP_CONFIG.CONTACT
 */
function setupContactLinks() {
  const whatsappBtn = document.getElementById('whatsappContactBtn');
  const emailBtn = document.getElementById('emailContactBtn');
  const contact = APP_CONFIG.CONTACT;

  if (!contact) return;

  if (whatsappBtn && contact.whatsappPhone) {
    const text = encodeURIComponent(contact.whatsappMessage || '');
    whatsappBtn.href = `https://wa.me/${contact.whatsappPhone}?text=${text}`;
  }

  if (emailBtn && contact.email) {
    const subject = encodeURIComponent(contact.emailSubject || '');
    const body = encodeURIComponent(contact.emailBody || '');
    emailBtn.href = `mailto:${contact.email}?subject=${subject}&body=${body}`;
  }
}

// Llamada inmediata de sincronización
updateResolveButtonState();