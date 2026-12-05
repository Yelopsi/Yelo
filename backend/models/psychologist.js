'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Psychologist extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      if (models.Payment) {
          this.hasMany(models.Payment, {
              foreignKey: 'psychologistId',
              as: 'payments'
          });
      }

      // Um Psicólogo pode ter muitas Avaliações (Reviews)
      this.hasMany(models.Review, {
        foreignKey: 'psychologistId',
        as: 'reviews'
      });

      // Um Psicólogo pode ser favoritado por muitos Pacientes (relação N:M)
      this.belongsToMany(models.Patient, {
        through: 'PatientFavorites', // Mesmo nome da tabela de junção
        as: 'favoritedBy'
      });

      // --- NOVO TRECHO (COLE ISTO AQUI) ---
      // Um Psicólogo pode ter muitos Artigos (Posts)
      // Usamos 'Post' (nome que demos no models/Post.js)
      if (models.Post) {
          this.hasMany(models.Post, { 
              foreignKey: 'psychologistId', 
              as: 'posts' 
          });
      }
      // Associação com o Fórum
      if (models.ForumPost) {
          this.hasMany(models.ForumPost, {
              foreignKey: 'PsychologistId'
          });
      }
      // Associação com Comentários do Fórum
      if (models.ForumComment) {
          this.hasMany(models.ForumComment, {
              foreignKey: 'PsychologistId'
          });
      }
      // Associação com Votos em Comentários do Fórum
      if (models.ForumCommentVote) {
          this.hasMany(models.ForumCommentVote, {
              foreignKey: 'PsychologistId'
          });
      }
      // Associação com Agendamentos
      if (models.Appointment) {
          this.hasMany(models.Appointment, {
              foreignKey: 'psychologistId',
              as: 'appointments'
          });
      }
      // ------------------------------------
    }
  }
  Psychologist.init({
    // --- CAMPOS ANTIGOS (Mantidos) ---
    nome: {
      type: DataTypes.STRING,
      allowNull: false
    },
    crp: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    senha: {
      type: DataTypes.STRING,
      allowNull: false
    },
    telefone: {
      type: DataTypes.STRING,
      allowNull: true
    },
    // --- NOVOS CAMPOS DE ENDEREÇO ---
    cep: {
      type: DataTypes.STRING,
      allowNull: true
    },
    rua: {
      type: DataTypes.STRING,
      allowNull: true
    },
    numero: {
      type: DataTypes.STRING,
      allowNull: true
    },
    bairro: {
      type: DataTypes.STRING,
      allowNull: true
    },
    complemento: {
      type: DataTypes.STRING,
      allowNull: true
    },
    cidade: {
      type: DataTypes.STRING,
      allowNull: true
    },
    estado: {
      type: DataTypes.STRING,
      allowNull: true
    },
    // -------------------------------
    ai_insights_cache: {
      type: DataTypes.JSONB,
      allowNull: true
    },
    fotoUrl: {
      type: DataTypes.STRING,
      allowNull: true
    },

    cpf: {
      type: DataTypes.STRING,
      allowNull: true, // Continua aceitando nulo (pois pode ser PJ)
      unique: true
    },
    // --- NOVO CAMPO ADICIONADO ---
    cnpj: {
      type: DataTypes.STRING,
      allowNull: true, // Aceita nulo (pois pode ser PF)
      unique: true
    },
    razao_social: {
      type: DataTypes.STRING,
      allowNull: true
    },
    bio: {
      type: DataTypes.TEXT, // Usar TEXT para biografias mais longas
      allowNull: true
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true
    },
    isAdmin: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    // --- STATUS VIP // ISENTO ---
    is_exempt: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    admin_billing_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    // --- FOLLOW-UPS CRM ---
    msg_incomplete_profile_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    aiOptimizationHistory: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    msg_analysis_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_feedback_billing_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_churn_followup_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_paid_churn_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_conversion_failure_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_low_performance_trial_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    msg_low_performance_paid_sent_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    plano: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null, // Valores: 'ESSENTIAL', 'CLINICAL', 'REFERENCE'
    },
    status: {
      type: DataTypes.STRING,
      defaultValue: 'pending' // pending, active, inactive, suspended
    },
    // --- MARCAÇÃO DA ANÁLISE DE IA ---
    isProfileAnalyzed: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    // --- MODAL DE BOAS VINDAS ---
    hasSeenWelcome: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    // --- MARCAÇÃO DE EMAIL DE AVALIAÇÃO ENVIADO ---
    evaluationEmailSent: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    // --- ADICIONE ESTE BLOCO NOVO ---
    cancelAtPeriodEnd: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // --- CONTROLE DE ASSINATURA (NOVOS CAMPOS) ---
    planExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Data limite do acesso. Usado para Trial e inadimplência.'
    },
    subscriptionId: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: 'ID da assinatura no Gateway de Pagamento (ex: sub_12345)'
    },
    subscribedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Data exata em que o psicólogo realizou a assinatura (conversão)'
    },
    // --- TIMELINE METRICS (LTV/CHURN) ---
    profileActivatedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    firstPaidAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Primeiro pagamento. O começo real da vida pagante do cliente.'
    },
    canceledAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Data efetiva em que o usuário parou de pagar.'
    },
    reactivatedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Se um usuário que cancelou voltar a pagar, esta é a data.'
    },
    // --- NOVOS CAMPOS PARA SESSÃO GRÁTIS E PAUSA DE PERFIL ---
    free_session_active: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    free_session_time: {
      type: DataTypes.STRING,
      allowNull: true
    },
    profile_paused: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    show_public_availability: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    lifetimeRevenue: {
      type: DataTypes.FLOAT,
      allowNull: true,
      defaultValue: 0,
      comment: 'Receita total historicamente gerada pelo cliente.'
    },
    // --- FIM CONTROLE DE ASSINATURA ---
    // --- CAMPOS NOVOS (Do Questionário) ---
    // (Os campos 'abordagem', 'especialidades', 'cidade', 'online' foram removidos)
    valor_sessao_numero: {
      type: DataTypes.FLOAT,
      allowNull: true
    },
    tipo_cobranca: {
      type: DataTypes.STRING,
      defaultValue: 'sessao',
      allowNull: true
    },
    valor_mensal_numero: {
      type: DataTypes.FLOAT,
      allowNull: true
    },
    ano_inicio_experiencia: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    formacao_nivel: {
      type: DataTypes.STRING,
      allowNull: true
    },
    formacao_desc: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    temas_atuacao: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    abordagens_tecnicas: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    genero_identidade: {
      type: DataTypes.STRING,
      allowNull: true
    },
    praticas_vivencias: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    disponibilidade_periodo: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    // --- NOVOS CAMPOS DE MATCH (AFINIDADE) ---
    publico_alvo: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    estilo_terapia: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },
    praticas_inclusivas: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: []
    },

    // --- INÍCIO DO NOVO CAMPO ---
    modalidade: {
      type: DataTypes.JSONB, // Definido como JSONB para casar com a coluna criada no server.js
      allowNull: true,
      defaultValue: []
    },
    // --- FIM DO NOVO CAMPO ---

    linkedin_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    instagram_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    facebook_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    tiktok_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    x_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // --- KPIs (DEFINITIVO) ---
    whatsapp_clicks: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        allowNull: false
    },
    profile_appearances: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        allowNull: false
    },
    // --- ADICIONADO PARA O COOLDOWN DE MATCH ---
    last_shown_match_at: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Registra a última vez que apareceu no Top 3 do Match para aplicar o cooldown'
    },
    // stripeSubscriptionId field removed
    subscription_payments_count: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    },
    // --- XP (NOVO) ---
    xp: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    remarketing_step: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    last_remarketing_at: {
        type: DataTypes.DATE
    },
    utm_source: {
        type: DataTypes.STRING
    },
    utm_medium: {
        type: DataTypes.STRING
    },
    utm_campaign: {
        type: DataTypes.STRING
    },
    utm_content: {
        type: DataTypes.STRING
    },
    first_utm_source: {
        type: DataTypes.STRING
    },
    first_utm_medium: {
        type: DataTypes.STRING
    },
    first_utm_campaign: {
        type: DataTypes.STRING
    },
    first_utm_content: {
        type: DataTypes.STRING
    },
    // --- GAMIFICATION (NOVO) ---
    authority_level: {
        type: DataTypes.STRING,
        defaultValue: 'nivel_iniciante' // nivel_iniciante, nivel_verificado, nivel_ativo, nivel_especialista, nivel_mentor
    },
    crpDocumentUrl: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    dailySummaryTime: {
      type: DataTypes.STRING,
      defaultValue: '08:00'
    },
    reminderHoursBefore: {
      type: DataTypes.INTEGER,
      defaultValue: 24
    },
    appReminderMinutesBefore: {
      type: DataTypes.INTEGER,
      defaultValue: 15, // Padrão: 15 minutos antes. -1 = desativado (não receber)
      allowNull: true
    },
    notificationPreferences: {
      type: DataTypes.JSONB,
      defaultValue: {
        new_blog_post: true,
        new_forum_post: true,
        post_comment: true,
        comment_reply: true,
        community_questions: true,
        payments: true
      },
      allowNull: true
    },
    badges: {
        type: DataTypes.JSONB,
        defaultValue: {} 
        // Ex: { semeador: 'bronze', voz_ativa: 'ouro', autentico: true, pioneiro: true }
    },
    google_business_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    google_place_id: {
        type: DataTypes.STRING,
        allowNull: true
    },
    google_reviews_data: {
        type: DataTypes.JSONB,
        allowNull: true,
        defaultValue: null
    },
    has_seen_gmb_modal: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    pricing_notice_jan27_status: {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null // 'acknowledged' | 'later' | null
    },
    pricing_notice_jan27_snooze_until: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null
    },
    video_url: {
        type: DataTypes.STRING(500),
        allowNull: true,
        defaultValue: null
    },
    video_poster_url: {
        type: DataTypes.STRING(500),
        allowNull: true,
        defaultValue: null
    },
    video_duration: {
        type: DataTypes.FLOAT,
        allowNull: true,
        defaultValue: null
    },
    video_public_id: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null
    },
    video_title: {
        type: DataTypes.STRING(140),
        allowNull: true,
        defaultValue: null
    }
  }, {
    sequelize,
    modelName: 'Psychologist',
    paranoid: true, // <--- ISSO É O SEGREDO! Ativa o soft delete (deletedAt)
    timestamps: true, // Garante que createdAt e updatedAt existam
    
    indexes: [
        { name: 'idx_psychologists_slug', fields: ['slug'] },
        { name: 'idx_psychologists_email', fields: ['email'] },
        { name: 'idx_psychologists_status_plano', fields: ['status', 'plano'] },
        { name: 'idx_psychologists_status_created_at', fields: ['status', 'createdAt'] }
    ]
  });
  return Psychologist;
};