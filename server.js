import express from 'express';
import cors from 'cors';
import fetch from 'node-fetch';
import { google } from 'googleapis';

const app = express();

app.use(cors());
app.use(express.json({ limit: '25mb' }));

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const auth = new google.auth.GoogleAuth({
  keyFile: 'so-spiritual-app-1f7e00dae2a8.json',
  scopes: ['https://www.googleapis.com/auth/androidpublisher'],
});

app.get('/', (req, res) => {
  res.send('Serveur Scanner So-Spiritual OK');
});

app.get('/google-play-check', async (req, res) => {
  try {
    const client = await auth.getClient();

    return res.json({
      success: true,
      message: 'Connexion Google Play API OK',
      email: client.email || 'Compte service connecté',
    });
  } catch (error) {
    console.error('Erreur Google Play API :', error);
    return res.status(500).json({
      success: false,
      error: 'Connexion Google Play API impossible.',
      details: error.message,
    });
  }
});

app.post('/scan', async (req, res) => {
  try {
    const imageBase64 = req.body?.imageBase64;

    if (!imageBase64) {
      return res.status(400).json({
        error: 'Image manquante.',
      });
    }

    if (!OPENAI_API_KEY) {
      return res.status(500).json({
        error: 'Clé API manquante côté serveur.',
      });
    }

    const prompt = `
Tu es un expert en minéralogie.
Analyse l'image d'un minéral envoyée par l'utilisateur.

Réponds UNIQUEMENT en JSON valide, sans texte autour, avec exactement cette structure :
{
  "mineralName": "Nom du minéral",
  "confidence": 85,
  "shortDescription": "Description courte en français",
  "color": "Couleur dominante",
  "probableFamily": "Famille probable",
  "warning": "Identification indicative uniquement."
}

Règles :
- confidence doit être un nombre entre 0 et 100
- shortDescription doit être courte et claire
- réponds toujours en français
- pas de markdown
- pas de balises
- pas d'explication hors JSON
`;

    const openAIResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: prompt,
              },
              {
                type: 'input_image',
                image_url: `data:image/jpeg;base64,${imageBase64}`,
              },
            ],
          },
        ],
      }),
    });

    const data = await openAIResponse.json();

    if (!openAIResponse.ok) {
      console.error('Erreur OpenAI:', JSON.stringify(data, null, 2));
      return res.status(openAIResponse.status).json({
        error: data?.error?.message || 'Erreur OpenAI.',
      });
    }

    const raw =
      data?.output_text ||
      data?.output
        ?.flatMap((item) => item.content || [])
        ?.find((content) => content.type === 'output_text')
        ?.text;

    if (!raw) {
      console.error('Réponse OpenAI vide:', JSON.stringify(data, null, 2));
      return res.status(500).json({
        error: 'Réponse vide du modèle.',
      });
    }

    let parsed;

    try {
      parsed = JSON.parse(raw);
    } catch (parseError) {
      console.error('JSON invalide reçu:', raw);
      return res.status(500).json({
        error: 'Réponse IA invalide.',
      });
    }

    return res.json({
      mineralName: parsed.mineralName || 'Minéral inconnu',
      confidence: Number(parsed.confidence ?? 0),
      shortDescription:
        parsed.shortDescription || 'Aucune description disponible.',
      color: parsed.color || 'Inconnue',
      probableFamily: parsed.probableFamily || 'Inconnue',
      warning: parsed.warning || 'Identification indicative uniquement.',
    });
  } catch (error) {
    console.error('Erreur serveur /scan :', error);
    return res.status(500).json({
      error: 'Erreur interne du serveur.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur Scanner So-Spiritual lancé sur le port ${PORT}`);
});