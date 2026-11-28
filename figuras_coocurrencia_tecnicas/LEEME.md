# figuras_coocurrencia_tecnicas

Figuras 1–7 del análisis inicial de co-ocurrencia de técnicas de caracterización (2.025 artículos de 7 familias de nanoportadores y nanomateriales, 23 técnicas). Las genera `src/plots.py` a partir de `data/`; el análisis completo está en `REPORT.md` y `README_ANALISIS_ORIGINAL.md`.

| Archivo | Qué muestra |
|---|---|
| `fig1_matriz_P_B_dado_A` | Probabilidad de usar la técnica B dado que se usa A, por familia |
| `fig2_divergente_lift_logOR` | Asociaciones entre pares: lift y log odds ratio con FDR |
| `fig3_red_de_tecnicas` | Red de técnicas con aristas por coeficiente phi |
| `fig4_upset_combinaciones` | Combinaciones de técnicas más frecuentes (UpSet) |
| `fig5_prevalencia_marginal` | Prevalencia de cada técnica por familia |
| `fig6_fila_EM_para_la_base` | Qué técnicas acompañan a la micrografía electrónica |
| `fig7_tendencia_temporal` | Tendencia por año |

`titles.json` guarda los títulos de cada figura.
