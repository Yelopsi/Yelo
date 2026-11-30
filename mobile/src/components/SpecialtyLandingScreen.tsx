import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import PublicHeader from './PublicHeader';
import PublicBottomNav from './PublicBottomNav';
import Footer from './Footer';
import YeloScrollView from './YeloScrollView';
import api from '../services/api';
import { resolvePhotoUrl } from '../utils/imageUrl';
import { SPECIALTY_BY_SLUG, SpecialtyPageConfig } from '../config/specialtyPages';

interface SamplePsi {
  slug: string;
  nome: string;
  crp: string;
  foto: string;
  modalidade: string;
  abordagem: string;
  temas: string[];
  bio: string;
  priceLabel: string;
  rating: string | null;
  reviews: number;
}

interface BlogPreview {
  slug: string;
  titulo: string;
  excerpt: string;
  byline: string;
}

interface QnaPreview {
  slug: string;
  title: string;
  excerpt: string;
  byline: string;
}

export default function SpecialtyLandingScreen({ slug }: { slug: string }) {
  const router = useRouter();
  const page: SpecialtyPageConfig | undefined = SPECIALTY_BY_SLUG[slug];

  const [selectedFocus, setSelectedFocus] = useState<string>(page?.defaultFocus || '');
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [loadingLive, setLoadingLive] = useState(true);
  const [samplePsis, setSamplePsis] = useState<SamplePsi[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPreview[]>([]);
  const [qnaThreads, setQnaThreads] = useState<QnaPreview[]>([]);

  useEffect(() => {
    if (!page) return;
    setSelectedFocus(page.defaultFocus);
    let mounted = true;

    const load = async () => {
      try {
        setLoadingLive(true);
        const res = await api.get(`/api/public/specialty/${slug}`);
        if (!mounted || !res?.data) return;
        setSamplePsis(Array.isArray(res.data.amostraRotativa) ? res.data.amostraRotativa : []);
        setBlogPosts(Array.isArray(res.data.blogPosts) ? res.data.blogPosts : []);
        setQnaThreads(Array.isArray(res.data.qnaThreads) ? res.data.qnaThreads : []);
      } catch (e) {
        // Falha silenciosa mantém a LP funcional com CTA direto para o Match
      } finally {
        if (mounted) setLoadingLive(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [slug, page]);

  if (!page) {
    return null;
  }

  const goToMatch = (includeFocus: boolean) => {
    const params: Record<string, string> = {};
    if (page.quizBaseParams.tema) params.tema = page.quizBaseParams.tema;
    if (page.quizBaseParams.abordagem) params.abordagem = page.quizBaseParams.abordagem;
    if (page.quizBaseParams.caracteristica) params.caracteristica = page.quizBaseParams.caracteristica;
    if (includeFocus && selectedFocus) params.foco = selectedFocus;

    router.push({
      pathname: '/questionario',
      params
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} />

        <YeloScrollView
          refreshColor="#1B4332"
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#ffffff' }}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
        >
          {/* HERO MATCH-FIRST */}
          <View className="bg-[#1B4332] px-[20px] pt-[24px] pb-[44px]">
            <View className="self-center bg-[#FFEE8C]/15 border border-[#FFEE8C]/45 rounded-full px-4 py-1.5 mb-4">
              <Text className="font-sans text-[#FFEE8C] text-[12px] font-bold text-center">
                ✓ {page.pillLabel}
              </Text>
            </View>

            <Text className="font-title text-white text-[28px] leading-[34px] text-center mb-3">
              {page.h1}
            </Text>

            <Text className="font-sans text-white/90 text-[15px] leading-[23px] text-center mb-6 max-w-[640px] self-center">
              {page.heroSub}
            </Text>

            {/* WIDGET INICIAR MATCH */}
            <View
              className="bg-white rounded-[22px] p-[20px] max-w-[680px] w-full self-center mb-5"
              style={{
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 10 },
                shadowOpacity: 0.22,
                shadowRadius: 24,
                elevation: 6
              }}
            >
              <View className="flex-row flex-wrap items-center justify-between gap-2 mb-3">
                <View className="bg-[#ecfdf5] rounded-full px-3 py-1">
                  <Text className="font-sans text-[#166534] text-[11px] font-extrabold uppercase tracking-wider">
                    Passo 1 do Match Inteligente
                  </Text>
                </View>
                <Text className="font-sans text-[#6b7280] text-[12px] font-semibold">
                  ⏱ Leva menos de 1 minuto • 100% gratuito
                </Text>
              </View>

              <Text className="font-title text-[#1B4332] text-[19px] leading-[25px] mb-3.5">
                {page.quizStepTitle}
              </Text>

              <View className="gap-2.5 mb-4">
                {page.quizOptions.map((opt) => {
                  const selected = selectedFocus === opt.focus;
                  return (
                    <TouchableOpacity
                      key={opt.focus}
                      activeOpacity={0.85}
                      onPress={() => setSelectedFocus(opt.focus)}
                      className={`rounded-[14px] px-4 py-3.5 border flex-row items-center justify-between gap-3 ${
                        selected
                          ? 'bg-[#E6F4F1] border-[#1B4332]'
                          : 'bg-[#f9fafb] border-[#e5e7eb]'
                      }`}
                    >
                      <Text
                        className={`font-sans text-[14px] font-semibold flex-1 ${
                          selected ? 'text-[#1B4332]' : 'text-[#1f2937]'
                        }`}
                      >
                        {opt.label}
                      </Text>
                      <Text className={`font-bold text-[15px] text-[#1B4332] ${selected ? 'opacity-100' : 'opacity-50'}`}>
                        →
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View className="pt-3 border-t border-[#f3f4f6] gap-3">
                <Text className="font-sans text-[#4b5563] text-[12.5px] leading-[18px] text-center">
                  Não precisa fazer cadastro para ver os resultados e falar com o/a psicólogo/a
                </Text>
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={() => goToMatch(true)}
                  className="bg-[#1B4332] rounded-full py-3.5 px-6 items-center"
                >
                  <Text className="font-sans text-[#FFEE8C] text-[15px] font-bold">
                    Continuar meu Match →
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View className="flex-row flex-wrap justify-center gap-x-4 gap-y-2">
              <Text className="font-sans text-[#E6F4F1] text-[12.5px] font-medium">★ 4.9/5 em satisfação dos pacientes</Text>
              <Text className="font-sans text-[#E6F4F1] text-[12.5px] font-medium">🛡️ CRP ativo verificado</Text>
              <Text className="font-sans text-[#E6F4F1] text-[12.5px] font-medium">💬 Direto no WhatsApp</Text>
            </View>
          </View>

          {/* POR QUE USAR O MATCH */}
          <View className="bg-white px-[20px] py-[38px]">
            <View className="max-w-[680px] w-full self-center mb-6">
              <Text className="font-title text-[#1B4332] text-[24px] leading-[30px] text-center mb-2">
                {page.whyHeading}
              </Text>
              <Text className="font-sans text-[#4b5563] text-[14.5px] leading-[22px] text-center">
                {page.whySubheading}
              </Text>
            </View>

            <View className="max-w-[680px] w-full self-center gap-3.5">
              {page.whySteps.map((step, idx) => (
                <View key={idx} className="bg-[#fdfaf6] border border-[#e7e3da] rounded-[18px] p-5">
                  <View className="w-8 h-8 rounded-full bg-[#1B4332] items-center justify-center mb-3">
                    <Text className="font-sans text-[#FFEE8C] font-bold text-[14px]">{idx + 1}</Text>
                  </View>
                  <Text className="font-title text-[#1B4332] text-[18px] mb-1.5">{step.title}</Text>
                  <Text className="font-sans text-[#4b5563] text-[14px] leading-[21px]">{step.desc}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* AMOSTRA ROTATIVA DE 3 ESPECIALISTAS */}
          <View className="bg-[#fdfaf6] px-[20px] py-[38px] border-t border-b border-[#ede7db]">
            <View className="max-w-[680px] w-full self-center mb-6">
              <Text className="font-title text-[#1B4332] text-[24px] leading-[30px] text-center mb-2">
                {page.sampleHeading}
              </Text>
              <Text className="font-sans text-[#4b5563] text-[14.5px] leading-[22px] text-center">
                {page.sampleSubheading}
              </Text>
            </View>

            {loadingLive ? (
              <View className="py-10 items-center">
                <ActivityIndicator size="large" color="#1B4332" />
              </View>
            ) : (
              <View className="max-w-[680px] w-full self-center gap-4">
                {samplePsis.map((psi) => (
                  <View
                    key={psi.slug}
                    className="bg-white border border-[#e5e7eb] rounded-[20px] p-5"
                    style={{
                      shadowColor: '#1B4332',
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.06,
                      shadowRadius: 16,
                      elevation: 2
                    }}
                  >
                    <View className="flex-row items-center gap-3.5 mb-3">
                      <Image
                        source={{ uri: resolvePhotoUrl(psi.foto) }}
                        className="w-[62px] h-[62px] rounded-full border-2 border-[#E6F4F1]"
                        resizeMode="cover"
                      />
                      <View className="flex-1">
                        <Text className="font-title text-[#1B4332] text-[18px] mb-1">{psi.nome}</Text>
                        <View className="self-start bg-[#ecfdf5] border border-[#bbf7d0] rounded-full px-2.5 py-0.5">
                          <Text className="font-sans text-[#166534] text-[11.5px] font-bold">✓ CRP {psi.crp}</Text>
                        </View>
                      </View>
                    </View>

                    <View className="flex-row flex-wrap items-center gap-2 pb-3 mb-3 border-b border-[#f3f4f6]">
                      {psi.reviews > 0 && psi.rating ? (
                        <Text className="font-sans text-[#92400e] text-[13px] font-bold">
                          ★ {psi.rating} ({psi.reviews} {psi.reviews === 1 ? 'avaliação' : 'avaliações'})
                        </Text>
                      ) : null}
                      <Text className="font-sans text-[#4b5563] text-[13px]">
                        {psi.reviews > 0 ? `• ${psi.modalidade}` : psi.modalidade}
                      </Text>
                    </View>

                    <View className="flex-row flex-wrap gap-1.5 mb-3">
                      <View className="bg-[#E6F4F1] rounded-full px-2.5 py-1">
                        <Text className="font-sans text-[#1B4332] text-[11.5px] font-bold">{psi.abordagem}</Text>
                      </View>
                      {(psi.temas || []).map((tema) => (
                        <View key={tema} className="bg-[#f3f4f6] rounded-full px-2.5 py-1">
                          <Text className="font-sans text-[#4b5563] text-[11.5px] font-medium">{tema}</Text>
                        </View>
                      ))}
                    </View>

                    <Text className="font-sans text-[#4b5563] text-[13.5px] leading-[20px] mb-4" numberOfLines={3}>
                      {psi.bio}
                    </Text>

                    <View className="pt-3 border-t border-[#f3f4f6] flex-row items-center justify-between gap-3">
                      <View className="flex-1">
                        <Text className="font-sans text-[#1B4332] text-[15px] font-bold" numberOfLines={1}>
                          {psi.priceLabel || 'Valor a combinar'}
                        </Text>
                        <Text className="font-sans text-[#6b7280] text-[11.5px]" numberOfLines={1}>
                          Combinado direto no WhatsApp
                        </Text>
                      </View>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push(`/${psi.slug}` as any)}
                        className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-full px-4 py-2"
                      >
                        <Text className="font-sans text-[#1B4332] text-[13px] font-bold">Ver perfil →</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            <View className="items-center mt-6 max-w-[680px] self-center w-full">
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => goToMatch(false)}
                className="bg-[#1B4332] rounded-full py-3.5 px-7 items-center"
              >
                <Text className="font-sans text-[#FFEE8C] text-[15px] font-bold">
                  {page.sampleCtaLabel}
                </Text>
              </TouchableOpacity>
              <Text className="font-sans text-[#6b7280] text-[12px] text-center mt-2.5">
                Match 100% gratuito e confidencial • Perfis rotativos exibidos apenas como amostra
              </Text>
            </View>
          </View>

          {/* SINAIS CLÍNICOS */}
          <View className="bg-white px-[20px] py-[38px]">
            <View className="max-w-[680px] w-full self-center mb-6">
              <Text className="font-title text-[#1B4332] text-[24px] leading-[30px] text-center mb-2">
                {page.signalsHeading}
              </Text>
              <Text className="font-sans text-[#4b5563] text-[14.5px] leading-[22px] text-center">
                {page.signalsSubheading}
              </Text>
            </View>

            <View className="max-w-[680px] w-full self-center gap-3.5">
              {page.signals.map((sig, idx) => (
                <View key={idx} className="bg-white border border-[#e7e3da] rounded-[18px] p-5">
                  <Text className="font-title text-[#1B4332] text-[17px] mb-1.5">{sig.title}</Text>
                  <Text className="font-sans text-[#4b5563] text-[14px] leading-[21px]">{sig.desc}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* CONTEÚDOS E-E-A-T (BLOG + COMUNIDADE) */}
          {(blogPosts.length > 0 || qnaThreads.length > 0) && (
            <View className="bg-[#fdfaf6] px-[20px] py-[38px] border-t border-[#ede7db]">
              <View className="max-w-[680px] w-full self-center mb-6">
                <Text className="font-title text-[#1B4332] text-[23px] leading-[29px] text-center mb-2">
                  {page.eeatHeading}
                </Text>
                <Text className="font-sans text-[#4b5563] text-[14px] text-center">
                  Material clínico produzido por profissionais com CRP ativo da rede Yelo.
                </Text>
              </View>

              <View className="max-w-[680px] w-full self-center gap-6">
                {blogPosts.length > 0 && (
                  <View className="gap-3">
                    <Text className="font-title text-[#1B4332] text-[18px]">Artigos selecionados no Blog</Text>
                    {blogPosts.map((post) => (
                      <TouchableOpacity
                        key={post.slug}
                        activeOpacity={0.85}
                        onPress={() => router.push({ pathname: '/blog', params: { slug: post.slug } })}
                        className="bg-white border border-[#e5e7eb] rounded-[16px] p-4"
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[15px] mb-1">{post.titulo}</Text>
                        <Text className="font-sans text-[#4b5563] text-[13px] leading-[19px] mb-2" numberOfLines={2}>
                          {post.excerpt}
                        </Text>
                        <Text className="font-sans text-[#166534] text-[12px] font-semibold">{post.byline}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {qnaThreads.length > 0 && (
                  <View className="gap-3">
                    <Text className="font-title text-[#1B4332] text-[18px]">Perguntas respondidas na Comunidade</Text>
                    {qnaThreads.map((q) => (
                      <TouchableOpacity
                        key={q.slug}
                        activeOpacity={0.85}
                        onPress={() => router.push('/perguntas')}
                        className="bg-white border border-[#e5e7eb] rounded-[16px] p-4"
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[15px] mb-1">{q.title}</Text>
                        <Text className="font-sans text-[#4b5563] text-[13px] leading-[19px] mb-2" numberOfLines={2}>
                          {q.excerpt}
                        </Text>
                        <Text className="font-sans text-[#166534] text-[12px] font-semibold">{q.byline}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            </View>
          )}

          {/* FAQ + AVISO DE CRISE */}
          <View className="bg-white px-[20px] py-[38px]">
            <View className="max-w-[680px] w-full self-center">
              <Text className="font-title text-[#1B4332] text-[24px] leading-[30px] text-center mb-6">
                {page.faqHeading}
              </Text>

              <View className="gap-3">
                {page.faqs.map((faq, idx) => {
                  const open = activeFaq === idx;
                  return (
                    <View key={idx} className="bg-white border border-[#e5e7eb] rounded-[16px] overflow-hidden">
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => setActiveFaq(open ? null : idx)}
                        className="p-4 flex-row items-center justify-between gap-3"
                      >
                        <Text className="font-sans font-bold text-[#1B4332] text-[14.5px] flex-1 leading-[20px]">
                          {faq.q}
                        </Text>
                        <Feather name={open ? 'minus' : 'plus'} size={18} color="#1B4332" />
                      </TouchableOpacity>
                      {open && (
                        <View className="px-4 pb-4">
                          <Text className="font-sans text-[#4b5563] text-[13.5px] leading-[20px]">
                            {faq.a}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>

              <View className="bg-[#fdfaf6] border border-[#e7e3da] rounded-[16px] p-4 mt-6">
                <Text className="font-sans text-[#374151] text-[13px] leading-[20px]">
                  <Text className="font-bold">Importante:</Text> a Yelo conecta pacientes a acompanhamento psicoterapêutico agendado. Se você estiver em crise aguda ou risco imediato, ligue gratuitamente para o <Text className="font-bold text-[#1B4332]">CVV (188)</Text>, <Text className="font-bold text-[#1B4332]">SAMU (192)</Text> ou procure o pronto-socorro mais próximo.
                </Text>
              </View>
            </View>
          </View>

          {/* CTA FINAL */}
          <View className="bg-[#fdfaf6] px-[20px] py-[38px] border-t border-[#ede7db]">
            <View className="bg-[#1B4332] rounded-[24px] p-7 max-w-[680px] w-full self-center items-center">
              <Text className="font-title text-white text-[23px] leading-[29px] text-center mb-2">
                {page.ctaHeading}
              </Text>
              <Text className="font-sans text-white/90 text-[14.5px] leading-[21px] text-center mb-5">
                {page.ctaSubheading}
              </Text>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => goToMatch(false)}
                className="bg-[#FFEE8C] rounded-full py-3.5 px-7"
              >
                <Text className="font-sans text-[#1B4332] text-[15px] font-bold">
                  Começar meu Match agora →
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <Footer topBgColor="#fdfaf6" />
        </YeloScrollView>

        <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
