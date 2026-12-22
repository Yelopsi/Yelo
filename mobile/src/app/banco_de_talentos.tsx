import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Dimensions, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import * as DocumentPicker from 'expo-document-picker';
import YeloScrollView from '../components/YeloScrollView';
import PublicHeader from '../components/PublicHeader';
import Footer from '../components/Footer';
import PublicBottomNav from '../components/PublicBottomNav';
import NativeSelectMenu from '../components/NativeSelectMenu';
import { getBaseUrl } from '../services/api';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

const { width } = Dimensions.get('window');

const AREAS_EQUIPE = [
  'Tecnologia & Produto',
  'Design & UX',
  'Conteúdo & Editorial',
  'Atendimento & CS',
  'Growth & Operações',
];

const AREA_OPTIONS = [
  { label: 'Selecione uma área...', value: '' },
  { label: 'Tecnologia & Produto', value: 'Tecnologia & Produto' },
  { label: 'Design & UX', value: 'Design & UX' },
  { label: 'Conteúdo & Editorial', value: 'Conteúdo & Editorial' },
  { label: 'Atendimento & Suporte (CS)', value: 'Atendimento & Suporte (CS)' },
  { label: 'Growth & Marketing', value: 'Growth & Marketing' },
  { label: 'Operações & Administrativo', value: 'Operações & Administrativo' },
  { label: 'Outra área', value: 'Outra área' },
];

const PILARES = [
  {
    icon: 'heart' as const,
    bg: '#F8F3ED',
    title: 'Propósito com Ética',
    desc: 'Construímos tecnologia para saúde mental sem sensacionalismo, respeitando o paciente e a autonomia clínica.',
  },
  {
    icon: 'compass' as const,
    bg: '#E6F4F1',
    title: '100% Remoto',
    desc: 'Operamos de forma remota no Brasil com foco em clareza, responsabilidade e comunicação direta entre áreas.',
  },
  {
    icon: 'sun' as const,
    bg: '#FFF8E1',
    title: 'Construção Genuína',
    desc: 'Valorizamos pessoas curiosas, cuidadosas com detalhes e comprometidas em gerar impacto real na vida de quem usa a Yelo.',
  },
];

export default function BancoDeTalentosScreen() {
  const router = useRouter();
  const [isScrolled, setIsScrolled] = useState(false);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [area, setArea] = useState('');
  const [perfilUrl, setPerfilUrl] = useState('');
  const [resumo, setResumo] = useState('');
  const [curriculo, setCurriculo] = useState<{ uri: string; name: string; size?: number } | null>(null);
  const [consent, setConsent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: '' | 'error' | 'success'; msg: string }>({ type: '', msg: '' });

  const formatFileSize = (bytes?: number) => {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return n > 0 ? `${n} B` : 'PDF';
  };

  const handlePickResume = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const asset = result.assets[0];
      const name = asset.name || 'curriculo.pdf';
      const isPdf = (asset.mimeType || '').toLowerCase() === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setStatus({ type: 'error', msg: 'Selecione apenas um arquivo em formato PDF (.pdf).' });
        return;
      }
      if (asset.size && asset.size > MAX_RESUME_BYTES) {
        setStatus({ type: 'error', msg: 'O currículo em PDF deve ter no máximo 5 MB.' });
        return;
      }

      setCurriculo({ uri: asset.uri, name, size: asset.size });
      setStatus({ type: '', msg: '' });
    } catch (_) {
      setStatus({ type: 'error', msg: 'Não foi possível selecionar o arquivo PDF.' });
    }
  };

  const handleSubmit = async () => {
    const n = nome.trim();
    const em = email.trim().toLowerCase();
    const tel = telefone.trim();
    const phoneDigits = tel.replace(/\D/g, '');
    const ar = area.trim();
    let url = perfilUrl.trim();
    const resText = resumo.trim();

    if (!n || !em || !tel || !ar || !url || !resText || !curriculo || !consent) {
      setStatus({
        type: 'error',
        msg: 'Preencha todos os campos obrigatórios, anexe seu currículo em PDF e aceite o termo de contato.',
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setStatus({ type: 'error', msg: 'Informe um e-mail válido.' });
      return;
    }

    if (phoneDigits.length < 10) {
      setStatus({ type: 'error', msg: 'Informe um WhatsApp válido com DDD.' });
      return;
    }

    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }

    setLoading(true);
    setStatus({ type: '', msg: '' });

    try {
      const formData = new FormData();
      formData.append('nome', n);
      formData.append('email', em);
      formData.append('telefone', tel);
      formData.append('area', ar);
      formData.append('perfilUrl', url);
      formData.append('resumo', resText);
      formData.append('consent', 'true');
      formData.append('source', 'app');
      formData.append('curriculo', {
        uri: curriculo.uri,
        name: curriculo.name.toLowerCase().endsWith('.pdf') ? curriculo.name : `${curriculo.name}.pdf`,
        type: 'application/pdf',
      } as any);

      const res = await fetch(`${getBaseUrl()}/api/public/banco-talentos`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data?.success) {
        setStatus({
          type: 'success',
          msg: 'Perfil enviado com sucesso! Quando surgir uma oportunidade alinhada, entraremos em contato.',
        });
        setNome('');
        setEmail('');
        setTelefone('');
        setArea('');
        setPerfilUrl('');
        setResumo('');
        setCurriculo(null);
        setConsent(false);
      } else {
        setStatus({
          type: 'error',
          msg: data?.error || 'Não foi possível enviar seu cadastro. Tente novamente.',
        });
      }
    } catch (_) {
      setStatus({
        type: 'error',
        msg: 'Erro de conexão. Tente novamente em instantes.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-[#fdfaf6]">
      <SafeAreaView edges={['top']} className={`flex-1 ${isScrolled ? 'bg-[#ffffff]' : 'bg-[#1B4332]'}`}>
        <PublicHeader isScrolled={isScrolled} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1"
        >
          <YeloScrollView
            className="flex-1 bg-[#fdfaf6]"
            refreshColor="#1B4332"
            onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
          >
            {/* HERO */}
            <View className="bg-[#1B4332] pt-8 pb-6 px-5 items-center">
              <View className="flex-row items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 mb-4">
                <Feather name="feather" size={14} color="#FFEE8C" />
                <Text className="font-sans font-bold text-[#FFEE8C] text-[12px] tracking-wide">
                  Cultura & Carreiras na Yelo
                </Text>
              </View>

              <Text className="font-title text-white text-[36px] text-center leading-[42px] mb-4">
                Banco de Talentos
              </Text>

              <Text className="font-sans text-white/90 text-[16px] text-center leading-[25px] max-w-[500px] mb-6">
                No momento não estamos com processos seletivos abertos, mas gostamos de manter portas abertas para pessoas que acreditam em uma saúde mental mais ética, humana e acessível.
              </Text>

              <View className="flex-row items-center gap-2.5 bg-white/10 border border-white/20 rounded-full px-4 py-2 mb-4">
                <View className="w-2.5 h-2.5 rounded-full bg-[#FFEE8C]" />
                <Text className="font-sans font-semibold text-white text-[13px]">
                  Sem vagas abertas no momento · Cadastro contínuo
                </Text>
              </View>
            </View>

            {/* WAVE */}
            <View className="w-full -mt-[1px] bg-[#fdfaf6]">
              <Svg viewBox="0 0 1200 120" width="100%" height={Math.max(40, width * (55 / 1200))} preserveAspectRatio="none" style={{ backgroundColor: '#1B4332' }}>
                <Path
                  fill="#fdfaf6"
                  d="M321.39,56.44c58-10.79,114.16-30.13,172-41.86,82.39-16.72,168.19-17.73,250.45-.39C823.78,31,906.67,72,985.66,92.83c70.05,18.48,146.53,26.09,214.34,3V0H0V27.35A600.21,600.21,0,0,0,321.39,56.44Z"
                  transform="translate(0,120) scale(1,-1)"
                />
              </Svg>
            </View>

            {/* MAIN CONTENT */}
            <View className="px-5 pt-4 pb-12">
              {/* 3 PILARES DA CULTURA */}
              <View className="gap-4 mb-7">
                {PILARES.map((pilar, idx) => (
                  <View
                    key={idx}
                    style={{ backgroundColor: pilar.bg }}
                    className="p-6 rounded-tl-[20px] rounded-tr-[40px] rounded-br-[20px] rounded-bl-[40px] border border-black/5"
                  >
                    <View className="w-11 h-11 rounded-full bg-white items-center justify-center mb-3 shadow-xs">
                      <Feather name={pilar.icon} size={20} color="#1B4332" />
                    </View>
                    <Text className="font-title text-[#1B4332] text-[20px] mb-1.5">
                      {pilar.title}
                    </Text>
                    <Text className="font-sans text-[#444] text-[14px] leading-[21px]">
                      {pilar.desc}
                    </Text>
                  </View>
                ))}
              </View>

              {/* INFO PANEL */}
              <View className="bg-white p-6 rounded-tl-[36px] rounded-tr-[20px] rounded-br-[36px] rounded-bl-[20px] border border-black/5 shadow-xs mb-6">
                <Text className="font-title text-[#1B4332] text-[24px] leading-[30px] mb-3">
                  Como funciona o nosso Banco de Talentos?
                </Text>
                <Text className="font-sans text-[#555] text-[15px] leading-[23px] mb-5">
                  Mesmo sem posições abertas hoje, consultamos esse banco sempre que surge uma nova demanda ou projeto na equipe da Yelo.
                </Text>

                <View className="bg-[#FFF8E1] border border-[#FFEE8C] rounded-[20px] p-4 mb-5">
                  <Text className="font-sans font-bold text-[#1B4332] text-[15px] mb-1">
                    Status atual: 0 vagas abertas
                  </Text>
                  <Text className="font-sans text-[#4a4a4a] text-[13px] leading-[20px]">
                    Quando uma nova oportunidade alinhada ao seu perfil surgir, nossa equipe entra em contato diretamente pelo e-mail ou WhatsApp informados.
                  </Text>
                </View>

                <Text className="font-sans font-bold text-[#1B4332] text-[13px] uppercase tracking-wider mb-3">
                  Áreas que costumam compor a equipe
                </Text>
                <View className="flex-row flex-wrap gap-2 mb-6">
                  {AREAS_EQUIPE.map((item) => (
                    <View key={item} className="bg-[#F8F3ED] border border-black/5 rounded-full px-3.5 py-2">
                      <Text className="font-sans font-semibold text-[#1B4332] text-[12px]">{item}</Text>
                    </View>
                  ))}
                </View>

                <View className="bg-[#E6F4F1] rounded-tl-[18px] rounded-tr-[30px] rounded-br-[18px] rounded-bl-[30px] p-5 border border-[#1B4332]/10">
                  <Text className="font-sans font-bold text-[#1B4332] text-[15px] mb-1.5">
                    É psicólogo(a) e quer atender pacientes pela Yelo?
                  </Text>
                  <Text className="font-sans text-[#444] text-[13px] leading-[20px] mb-3.5">
                    O cadastro de profissionais parceiros com CRP ativo acontece na nossa página dedicada à rede clínica.
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => router.push('/profissionais')}
                    className="self-start bg-[#1B4332] rounded-full px-4 py-2.5 flex-row items-center gap-2"
                  >
                    <Text className="font-sans font-bold text-white text-[13px]">
                      Conhecer Para Profissionais →
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* FORMULÁRIO */}
              <View className="bg-white p-6 rounded-tl-[20px] rounded-tr-[42px] rounded-br-[20px] rounded-bl-[42px] border border-black/5 shadow-sm">
                <Text className="font-title text-[#1B4332] text-[24px] mb-1.5">
                  Deixe seu perfil salvo
                </Text>
                <Text className="font-sans text-[#666] text-[14px] leading-[21px] mb-6">
                  Preencha seus dados abaixo para considerarmos você em futuras oportunidades.
                </Text>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">Nome completo *</Text>
                  <TextInput
                    className="bg-white border border-[#ced4da] rounded-[50px] px-5 py-3.5 font-sans text-[15px] text-[#333]"
                    placeholder="Seu nome"
                    placeholderTextColor="#adb5bd"
                    autoCapitalize="words"
                    value={nome}
                    onChangeText={setNome}
                  />
                </View>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">E-mail *</Text>
                  <TextInput
                    className="bg-white border border-[#ced4da] rounded-[50px] px-5 py-3.5 font-sans text-[15px] text-[#333]"
                    placeholder="voce@exemplo.com"
                    placeholderTextColor="#adb5bd"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">WhatsApp *</Text>
                  <TextInput
                    className="bg-white border border-[#ced4da] rounded-[50px] px-5 py-3.5 font-sans text-[15px] text-[#333]"
                    placeholder="(11) 99999-9999"
                    placeholderTextColor="#adb5bd"
                    keyboardType="phone-pad"
                    value={telefone}
                    onChangeText={setTelefone}
                  />
                </View>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">Área de interesse *</Text>
                  <NativeSelectMenu
                    options={AREA_OPTIONS}
                    selectedValue={area}
                    onSelect={(val) => setArea(val)}
                    style={{ width: '100%' }}
                  >
                    <View
                      style={{
                        backgroundColor: '#ffffff',
                        borderWidth: 1,
                        borderColor: '#ced4da',
                        borderRadius: 50,
                        paddingHorizontal: 20,
                        paddingVertical: 14,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        width: '100%',
                      }}
                    >
                      <Text
                        className={`font-sans text-[15px] flex-1 mr-2 ${area ? 'text-[#333]' : 'text-[#adb5bd]'}`}
                        numberOfLines={1}
                      >
                        {area || 'Selecione uma área...'}
                      </Text>
                      <Feather name="chevron-down" size={20} color="#555" />
                    </View>
                  </NativeSelectMenu>
                </View>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">LinkedIn, Portfólio ou GitHub *</Text>
                  <TextInput
                    className="bg-white border border-[#ced4da] rounded-[50px] px-5 py-3.5 font-sans text-[15px] text-[#333]"
                    placeholder="https://www.linkedin.com/in/seu-perfil"
                    placeholderTextColor="#adb5bd"
                    keyboardType="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={perfilUrl}
                    onChangeText={setPerfilUrl}
                  />
                </View>

                <View className="mb-4">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">Conte brevemente sobre você *</Text>
                  <TextInput
                    className="bg-white border border-[#ced4da] rounded-[24px] px-5 py-4 font-sans text-[15px] text-[#333] h-[110px]"
                    placeholder="Sua experiência, projetos que curte construir e por que gostaria de trabalhar com a Yelo..."
                    placeholderTextColor="#adb5bd"
                    multiline
                    textAlignVertical="top"
                    value={resumo}
                    onChangeText={setResumo}
                  />
                </View>

                <View className="mb-5">
                  <Text className="font-sans font-semibold text-[#333] text-[14px] mb-2">Currículo em PDF *</Text>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handlePickResume}
                    style={{
                      borderWidth: 1.5,
                      borderStyle: 'dashed',
                      borderColor: curriculo ? '#1B4332' : '#94a3b8',
                      backgroundColor: curriculo ? '#f0f7f4' : '#f9fafb',
                      borderRadius: 16,
                      paddingVertical: 16,
                      paddingHorizontal: 14,
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Feather name={curriculo ? 'file-text' : 'upload'} size={20} color="#1B4332" />
                    <Text className="font-sans font-bold text-[#1B4332] text-[14px] text-center" numberOfLines={2}>
                      {curriculo ? curriculo.name : 'Toque para anexar seu currículo em PDF'}
                    </Text>
                    <Text className="font-sans text-[#64748b] text-[12px] text-center">
                      {curriculo ? `${formatFileSize(curriculo.size)} • Toque para trocar` : 'Apenas arquivo .pdf • Máximo 5 MB'}
                    </Text>
                  </TouchableOpacity>
                  {curriculo && (
                    <TouchableOpacity
                      onPress={() => setCurriculo(null)}
                      style={{ alignSelf: 'flex-end', marginTop: 6 }}
                    >
                      <Text className="font-sans font-semibold text-[#b91c1c] text-[12px]">Remover arquivo</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setConsent((prev) => !prev)}
                  className="flex-row items-start gap-3 mb-5"
                >
                  <View
                    className={`w-5 h-5 mt-0.5 rounded-[5px] border items-center justify-center ${
                      consent ? 'bg-[#1B4332] border-[#1B4332]' : 'bg-white border-[#9ca3af]'
                    }`}
                  >
                    {consent && <Feather name="check" size={13} color="#ffffff" />}
                  </View>
                  <Text className="font-sans text-[#444] text-[13px] leading-[19px] flex-1">
                    Autorizo a Yelo a armazenar e consultar meus dados e currículo do Banco de Talentos para futuras oportunidades de trabalho.
                  </Text>
                </TouchableOpacity>

                {status.msg ? (
                  <Text
                    className={`font-sans font-bold text-[14px] mb-4 text-center ${
                      status.type === 'error' ? 'text-[#b91c1c]' : 'text-[#166534]'
                    }`}
                  >
                    {status.msg}
                  </Text>
                ) : null}

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleSubmit}
                  disabled={loading}
                  className="bg-[#FFEE8C] rounded-[50px] py-4 items-center justify-center shadow-sm"
                >
                  {loading ? (
                    <ActivityIndicator color="#1B4332" />
                  ) : (
                    <Text className="font-sans font-extrabold text-[#1B4332] text-[15px]">
                      Enviar para o Banco de Talentos
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            <Footer />
          </YeloScrollView>
          <PublicBottomNav />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
