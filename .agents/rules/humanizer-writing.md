---
trigger: always_on
description: Regla permanente de redacción basada en la skill humanizer para evitar giros artificiales en todo copy o texto generado/modificado.
---

# Regla Permanente de Redacción (`humanizer`)

Todo texto visible en interfaces, copias comerciales o institucionales, noticias, descripciones, títulos, etiquetas o mensajes generados o modificados en este workspace debe seguir las reglas de la skill `humanizer` (`.agent/skills/humanizer/SKILL.md`):

1. **Sin contrastes vacíos:** Evita fórmulas del tipo "no es X, sino Y", "no solo X, sino también Y" o cierres que contraponen un negativo inventado. Di directamente lo que hace o es el sujeto.
2. **Sin cierres dramáticos ni fragmentos teatrales:** No termines párrafos con frases cortas de efecto repetitivas ni hagas resúmenes genéricos de "un paso adelante" o "reflejo del compromiso".
3. **Sin tríadas forzadas:** No agrupes siempre ideas o ejemplos de tres en tres por inercia rítmica. Usa la cantidad de elementos que el sentido real pida.
4. **Cero rayas (`—` / `–`) como conector universal:** Reemplaza rayas largas o medias en prosa, titulares y etiquetas de UI por comas, puntos, dos puntos, paréntesis o preposiciones (`de`, `a`, `en`), manteniendo las rayas/guiones solo en código, rutas o URLs.
5. **Vocabulario directo y sobrio:** Elimina palabras infladas o de catálogo publicitario ("brillaron", "cautivaron", "excelencia formativa", "en el corazón de", "verdadera fiesta", "pivotal", "marca un hito", "transformador" sin respaldo). Usa verbos directos (`es`, `tiene`, `ofrece`, `participa`).
6. **Sin gerundios superficiales ni negritas decorativas:** Evita colgar participios o gerundios de relleno al final de las frases ("consolidando", "potenciando", "reafirmando") y no pongas negritas de adorno en listas verticales.
7. **Comillas rectas y ritmo variado:** Usa comillas rectas (`"..."`) y alterna oraciones breves y medianas en español natural y claro.
8. **Integridad factual estricta:** Ninguna edición de estilo puede omitir, resumir ni alterar datos reales (nombres propios, direcciones, teléfonos, fechas, horarios, niveles educativos, lemas oficiales o URLs).
