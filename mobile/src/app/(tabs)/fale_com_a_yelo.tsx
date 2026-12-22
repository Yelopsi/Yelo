import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, KeyboardAvoidingView, Platform, Linking, Alert, ActivityIndicator } from 'react-native';
import YeloScrollView from '../../components/YeloScrollView';
import NativeSelectMenu from '../../components/NativeSelectMenu';

import { Feather, FontAwesome } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { isMobileNewPricingActive } from '../../utils/pricingLaunch';

const SUPORTE_ASSUNTOS = [
  { label: 'Dúvida sobre a plataforma', value: 'Dúvida sobre a plataforma' },
  { label: 'Suporte técnico', value: 'Suporte técnico' },
  { label: 'Financeiro e assinatura', value: 'Financeiro e assinatura' },
  { label: 'Sugestão de melhoria', value: 'Sugestão de melhoria' },
  { label: 'Outro assunto', value: 'Outro assunto' },
];

export default function FaleComAYeloScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [assunto, setAssunto] = useState('Dúvida sobre a plataforma');
  const [mensagem, setMensagem] = useState('');
  const [sending, setSending] = useState(false);

  const toggleFaq = (index: number) => {
    setActiveFaq(activeFaq === index ? null : index);
  };

  const openWhatsApp = () => {
    const numeroYelo = '5511988887723';
    const msg = encodeURIComponent('Olá! Sou psicólogo cadastrado na Yelo e preciso de ajuda com:');
    Linking.openURL(`https://wa.me/${numeroYelo}?text=${msg}`).catch(() => {
      Alert.alert('Suporte Yelo', 'Envie um e-mail para oi@yelopsi.com.br ou use o formulário abaixo.');
    });
  };

  const faqs = [
    {
      q: "Como começar a receber pacientes?",
      a: "Para começar a receber pacientes, certifique-se de que seu perfil está 100% completo e verificado. Adicione horários disponíveis na sua agenda em \"Clínica\" > \"Minha Agenda\". Perfis completos e com horários aparecem com prioridade no match!"
    },
    {
      q: "Como funciona o Plano Comunidade e o Plano Essencial?",
      a: "O Plano Comunidade oferece acesso gratuito às ferramentas internas da Yelo (agenda, financeiro e fórum). Já o Plano Essencial inclui visibilidade nas buscas, página pública e indicadores completos de pacientes. Você pode consultar seu status atual em \"Ajustes\" > \"Assinatura & Planos\"."
    },
    {
      q: "Como cancelar a renovação da minha assinatura?",
      a: "Caso possua uma assinatura ativa com renovação automática, você pode cancelar a renovação a qualquer momento em \"Ajustes\" > \"Assinatura & Planos\". Seu acesso continua até o fim do período vigente."
    },
    {
      q: "Como preencher meu perfil corretamente?",
      a: "Vá em \"Ajustes\" > \"Meu Perfil\". Capriche na sua biografia, adicione uma foto profissional e preencha todos os campos de especialidades e atuação. Um perfil completo aumenta em até 3x suas chances de receber contatos."
    },
    {
      q: "Como reagendar sessões?",
      a: "Na sua agenda, clique no agendamento que deseja alterar. No modal que se abrirá, você terá a opção de \"Reagendar\". O sistema buscará seus próximos horários livres e você poderá selecionar um novo dia/hora para a sessão."
    }
  ];

  return (
    <View className="flex-1 bg-[#f9fafb]">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <YeloScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>

          {/* HEADER INVISÍVEL PARA ESPAÇAMENTO E VOLTAR */}
          <View className="mx-6 mt-6 mb-4 flex-row items-center">
            <TouchableOpacity onPress={() => router.back()} className="w-10 h-10 bg-white border border-[#e0e0e0] rounded-full items-center justify-center shadow-[0_4px_20px_rgba(0,0,0,0.03)] mr-4">
              <Feather name="arrow-left" size={20} color="#1B4332" />
            </TouchableOpacity>
            <Text className="font-title text-[22px] text-[#1B4332] flex-1">Suporte Yelo</Text>
          </View>

          {/* HEADER PRINCIPAL */}
          <View className="mx-6 bg-[#1B4332] p-6 rounded-[20px] shadow-[0_4px_20px_rgba(0,0,0,0.03)] mb-6">
            <Text className="font-title text-[24px] text-white mb-2 leading-tight">Fale direto com a Yelo</Text>
            <Text className="font-sans text-[15px] text-white/85 leading-relaxed">
              Dúvidas, problemas técnicos ou sugestões? Nossa equipe responde rapidamente pelo WhatsApp.
            </Text>
          </View>

          {/* WHATSAPP CARD */}
          <View className="mx-6 bg-[#16a34a] border border-[#15803d] p-6 rounded-[20px] mb-8 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
            <Text className="font-title text-[22px] text-white mb-2">Suporte rápido e direto</Text>
            <Text className="font-sans text-[15px] text-white/90 mb-6 leading-relaxed">
              Fale com nossa equipe sem precisar abrir chamados ou esperar e-mails.
            </Text>

            <View className="self-start bg-white/20 border border-white/20 px-4 py-2 rounded-[50px] flex-row items-center gap-2 mb-6">
              <Feather name="clock" size={14} color="white" />
              <Text className="font-sans text-[13px] text-white">Tempo de resposta: <Text className="font-bold">poucos minutos</Text></Text>
            </View>

            <TouchableOpacity onPress={openWhatsApp} className="bg-white w-full py-4 rounded-[50px] flex-row items-center justify-center gap-2 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <FontAwesome name="whatsapp" size={20} color="#16a34a" />
              <Text className="font-sans font-bold text-[#16a34a] text-[16px]">Falar pelo WhatsApp</Text>
            </TouchableOpacity>
          </View>

          {/* FAQ */}
          <View className="px-6 mb-8">
            <Text className="font-title text-[20px] text-[#1B4332] text-center mb-3">Dúvidas Frequentes</Text>
            <TouchableOpacity
              onPress={() => router.navigate('/(tabs)/faq')}
              activeOpacity={0.8}
              className="self-center bg-[#f0fdf4] border border-[#bbf7d0] px-4 py-2 rounded-full mb-5"
            >
              <Text className="font-sans font-bold text-[#166534] text-[13px]">
                Explorar Central de Ajuda completa (FAQ) →
              </Text>
            </TouchableOpacity>

            {faqs.map((faq, index) => (
              <View key={index} className="bg-white border border-[#f0f0f0] rounded-[12px] mb-3 overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
                <TouchableOpacity onPress={() => toggleFaq(index)} className="p-5 flex-row justify-between items-center bg-[#fff]">
                  <Text className="font-sans font-bold text-[#333] text-[15px] flex-1 mr-4">{faq.q}</Text>
                  <Feather name={activeFaq === index ? "chevron-up" : "chevron-down"} size={20} color="#1B4332" />
                </TouchableOpacity>
                {activeFaq === index && (
                  <View className="px-5 pb-5">
                    <Text className="font-sans text-[#555] text-[14px] leading-relaxed">{faq.a}</Text>
                  </View>
                )}
              </View>
            ))}
          </View>

          {/* FORMULÁRIO ALTERNATIVO */}
          <View className="mx-6 bg-[#f8f9fa] border border-[#e9ecef] rounded-[16px] p-6 items-center mb-6">
            <Text className="font-sans font-medium text-[#555] text-[16px] text-center mb-6">Prefere enviar uma mensagem por aqui? Sem problemas.</Text>

            <View className="w-full mb-4">
              <Text className="font-sans font-bold text-[#333] text-[14px] mb-2">Assunto</Text>
              <NativeSelectMenu
                options={SUPORTE_ASSUNTOS}
                selectedValue={assunto}
                onSelect={(val) => setAssunto(val)}
                style={{ width: '100%' }}
              >
                <View
                  style={{
                    backgroundColor: '#ffffff',
                    borderWidth: 1,
                    borderColor: '#cccccc',
                    borderRadius: 999,
                    paddingHorizontal: 18,
                    paddingVertical: 14,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                  }}
                >
                  <Text className="font-sans text-[#333] text-[15px] flex-1 mr-2" numberOfLines={1}>
                    {assunto}
                  </Text>
                  <Feather name="chevron-down" size={16} color="#666" />
                </View>
              </NativeSelectMenu>
            </View>

            <View className="w-full mb-4">
              <Text className="font-sans font-bold text-[#333] text-[14px] mb-2">Sua Mensagem</Text>
              <TextInput
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                autoCorrect={true}
                spellCheck={true}
                autoCapitalize="sentences"
                value={mensagem}
                onChangeText={setMensagem}
                placeholder="Descreva sua questão..."
                className="bg-white border border-[#ccc] rounded-[16px] p-4 font-sans text-[15px] text-[#333] min-h-[120px]"
              />
            </View>

            <TouchableOpacity
              disabled={sending}
              onPress={async () => {
                if (sending) return;
                if (!mensagem.trim()) {
                  Alert.alert('Atenção', 'Escreva sua mensagem antes de enviar.');
                  return;
                }
                try {
                  setSending(true);
                  await api.post('/api/public/contato', {
                    nome: user?.nome || 'Psicólogo Yelo',
                    email: user?.email || 'suporte@yelopsi.com.br',
                    assunto,
                    mensagem: mensagem.trim(),
                  });
                  setMensagem('');
                  Alert.alert('Mensagem Enviada', 'Nossa equipe recebeu sua solicitação e responderá em breve!');
                } catch (err: any) {
                  Alert.alert(
                    'Erro ao enviar',
                    err?.response?.data?.error || 'Não foi possível enviar sua mensagem agora. Tente novamente.'
                  );
                } finally {
                  setSending(false);
                }
              }}
              className="bg-[#1B4332] py-4 px-8 rounded-[50px] shadow-[0_4px_20px_rgba(0,0,0,0.03)] mt-2 items-center justify-center"
              style={{ opacity: sending ? 0.7 : 1 }}
            >
              {sending ? (
                <ActivityIndicator color="white" size="small" />
              ) : (
                <Text className="font-sans font-bold text-white text-[15px]">Enviar Mensagem</Text>
              )}
            </TouchableOpacity>
          </View>

        </YeloScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
