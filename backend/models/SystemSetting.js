module.exports = (sequelize, DataTypes) => {
  const SystemSetting = sequelize.define('SystemSetting', {
    // Estado do Sistema
    maintenance_mode: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    allow_registrations: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    },
    // Precificação (Decimal para precisão financeira)
    price_Essencial: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.00
    },
    price_Clínico: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.00
    },
    price_sol: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.00
    },
    // Contatos
    whatsapp_support: {
      type: DataTypes.STRING,
      defaultValue: ''
    },
    email_support: {
      type: DataTypes.STRING,
      defaultValue: ''
    },
    // Easter Egg: Recorde Histórico de Assinantes
    max_subscribers_record: {
      type: DataTypes.INTEGER,
      defaultValue: 16
    },
    // CMO Simulator: Meta persistida no banco
    cmo_sim_target_subs: {
      type: DataTypes.INTEGER,
      defaultValue: 70
    },
    cmo_sim_target_months: {
      type: DataTypes.INTEGER,
      defaultValue: 3
    },
    cmo_sim_start_date: {
      type: DataTypes.DATE,
      allowNull: true
    },
    cmo_sim_start_subs: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    cmo_sim_reinvest_rate: {
      type: DataTypes.INTEGER,
      defaultValue: 100
    },
    cmo_sim_extra_cash: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0
    },
    cmo_sim_curiosity_goal: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    cmo_sim_mode: {
      type: DataTypes.STRING,
      defaultValue: 'acelerador'
    },
    cmo_sim_max_budget: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 2000.00
    },
    cmo_ai_action_plan: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    cmo_sim_fixed_opex: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0
    },
    cmo_sim_tax_rate: {
      type: DataTypes.DECIMAL(5, 4),
      defaultValue: 0
    },
    cmo_sim_other_var_rate: {
      type: DataTypes.DECIMAL(5, 4),
      defaultValue: 0
    },
    tax_variable_rate: {
      type: DataTypes.DECIMAL(5, 4),
      allowNull: true,
      defaultValue: null
    },
    tax_fixed_monthly: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
      defaultValue: null
    },
    required_cash_reserve: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      defaultValue: null
    },
    company_legal_name: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null
    },
    company_cnpj: {
      type: DataTypes.STRING(32),
      allowNull: true,
      defaultValue: null
    },
    tax_regime: {
      type: DataTypes.STRING(40),
      allowNull: true,
      defaultValue: 'SIMPLES_NACIONAL'
    },
    auto_recurring_expenses: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null
    },
    credit_card_closing_day: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 26
    },
    nf_service_municipality: {
      type: DataTypes.STRING(120),
      allowNull: true,
      defaultValue: 'São Paulo'
    },
    nf_ctrib_nac: {
      type: DataTypes.STRING(120),
      allowNull: true,
      defaultValue: '17.06.01'
    },
    nf_service_nbs: {
      type: DataTypes.STRING(120),
      allowNull: true,
      defaultValue: '1.1406.19.00'
    },
    nf_ibs_cst: {
      type: DataTypes.STRING(40),
      allowNull: true,
      defaultValue: '000'
    },
    nf_ibs_class_trib: {
      type: DataTypes.STRING(40),
      allowNull: true,
      defaultValue: '000001'
    },
    nf_ibs_ind_op: {
      type: DataTypes.STRING(40),
      allowNull: true,
      defaultValue: '100301'
    },
    system_changelog_data: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null
    },
    roadmap_state: {
      type: DataTypes.JSONB,
      allowNull: true
    }
  });

  return SystemSetting;
};